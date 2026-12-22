"""Policy + value networks for RACE RL, and export/import of the JSON weight format read by rl.js."""
import json
import warnings
import torch
import torch.nn as nn
import torch.nn.functional as F

warnings.filterwarnings('ignore', message='.*index_reduce.*')
S_DIM, A_DIM, E_DIM, H, H2 = 71, 53, 16, 128, 128
ENC_HID = 48
# cf2 board view (rl.js rlBoard / _rlEncodeBoard; keep identical)
B_TF, B_D, B_HEADS, B_FF, B_MAXT, B_VERSION = 20, 32, 2, 48, 48, 1
WIDE = 256  # H, H2 and value hidden of cf2 nets
LEGACY_A = (43, 49)  # older option-feature widths; new features are always appended at the end of the option block


def upgrade_optim_state(opt_sd):
    """Zero-pad Adam moments of l1.weight saved at an older input width, so a resumed optimizer matches the upgraded net.
    Returns (state_dict, number_of_tensors_padded); the input is not modified."""
    if not opt_sd or "state" not in opt_sd:
        return opt_sd, 0
    olds = {s + a + E_DIM: (s, a) for s in (48, S_DIM) for a in LEGACY_A}
    state, n = {}, 0
    for k, st in opt_sd["state"].items():
        st = dict(st)
        for key, v in st.items():
            if torch.is_tensor(v) and v.dim() == 2 and v.shape[0] == H and v.shape[1] in olds:
                s, a = olds[v.shape[1]]
                st[key] = expand_l1_weight(v, s, S_DIM, a, A_DIM, E_DIM)
                n += 1
        state[k] = st
    return {**opt_sd, "state": state}, n


def expand_s_weight(v1, old_S=48, new_S=S_DIM):
    """Expand v1.weight [VH, old_S] -> [VH, new_S] keeping trained weights intact."""
    if v1.shape[1] == new_S:
        return v1
    out = torch.zeros((v1.shape[0], new_S), dtype=v1.dtype, device=v1.device)
    out[:, :old_S] = v1[:, :old_S]
    return out


def expand_l1_weight(w1, old_S=48, new_S=S_DIM, old_A=43, new_A=A_DIM, old_E=E_DIM):
    """Expand l1.weight [H, old_S+old_A+old_E] -> [H, new_S+new_A+old_E] keeping trained weights intact."""
    if w1.shape[1] == new_S + new_A + old_E:
        return w1
    out = torch.zeros((w1.shape[0], new_S + new_A + old_E), dtype=w1.dtype, device=w1.device)
    out[:, :old_S] = w1[:, :old_S]
    out[:, new_S:new_S + old_A] = w1[:, old_S:old_S + old_A]
    out[:, new_S + new_A:] = w1[:, old_S + old_A:]
    return out


def upgrade_state_dict(sd):
    """Upgrade legacy S=48 / A=43 / A=49 checkpoints seamlessly to S=71, A=53 (new inputs zero) without losing existing weights."""
    sd = dict(sd)
    if "board.tok.weight" in sd:  # cf2 checkpoint: already current
        return sd
    w1 = sd.get("l1.weight")
    if w1 is not None and w1.shape[1] != S_DIM + A_DIM + E_DIM:
        in_d = w1.shape[1]
        pair = next(((s, a) for s in (48, S_DIM) for a in LEGACY_A + (A_DIM,) if s + a + E_DIM == in_d), None)
        if pair is None:
            raise AssertionError(f"Unsupported l1.weight input dim: {in_d}")
        sd["l1.weight"] = expand_l1_weight(w1, pair[0], S_DIM, pair[1], A_DIM, E_DIM)
    v1 = sd.get("v1.weight")
    if v1 is not None and v1.shape[1] != S_DIM:
        if v1.shape[1] not in (48, S_DIM):
            raise AssertionError(f"Unsupported v1.weight input dim: {v1.shape[1]}")
        sd["v1.weight"] = expand_s_weight(v1, v1.shape[1], S_DIM)
    if "vp_head.weight" not in sd:
        vh = sd["v1.weight"].shape[0] if "v1.weight" in sd else 128
        sd["vp_head.weight"] = torch.zeros((1, vh), dtype=sd["v2.weight"].dtype if "v2.weight" in sd else torch.float32)
        sd["vp_head.bias"] = torch.zeros((1,), dtype=sd["vp_head.weight"].dtype)
    return sd


class BoardEncoder(nn.Module):
    """Self-attention set encoder over visible-card tokens plus the option -> board cross-attention projections."""

    def __init__(self, A, E, TF=B_TF, D=B_D, heads=B_HEADS, FF=B_FF):
        super().__init__()
        self.D, self.heads, self.FF, self.TF = D, heads, FF, TF
        self.tok = nn.Linear(E + TF, D)
        self.q, self.k, self.v, self.o = (nn.Linear(D, D, bias=False) for _ in range(4))
        self.f1, self.f2 = nn.Linear(D, FF), nn.Linear(FF, D)
        self.cq = nn.Linear(A + E, D)
        self.ck, self.cv = nn.Linear(D, D, bias=False), nn.Linear(D, D, bias=False)
        for m in (self.tok, self.f1):
            nn.init.orthogonal_(m.weight, 2 ** 0.5); nn.init.zeros_(m.bias)
        for m in (self.q, self.k, self.v, self.ck, self.cv, self.cq):
            nn.init.orthogonal_(m.weight, 1.0)
        nn.init.zeros_(self.cq.bias)
        nn.init.orthogonal_(self.o.weight, 0.5); nn.init.orthogonal_(self.f2.weight, 0.5); nn.init.zeros_(self.f2.bias)

    def encode(self, x, mask):
        """x [n,T,E+TF], mask [n,T] -> (pooled [n,2D], K [n,T,heads,dk], V [n,T,heads,dk], mask)."""
        n, T, _ = x.shape
        nh, dk = self.heads, self.D // self.heads
        h = F.relu(self.tok(x))
        split = lambda t: t.view(n, T, nh, dk)
        score = torch.einsum("nthd,nuhd->nhtu", split(self.q(h)), split(self.k(h))) * dk ** -0.5
        score = score.masked_fill(~mask[:, None, None, :], -1e9)
        o = torch.einsum("nhtu,nuhd->nthd", score.softmax(-1), split(self.v(h))).reshape(n, T, self.D)
        h1 = h + self.o(o)
        h2 = h1 + self.f2(F.relu(self.f1(h1)))
        m = mask.unsqueeze(2)
        cnt = mask.sum(1, keepdim=True)
        mean = torch.where(m, h2, torch.zeros_like(h2)).sum(1) / cnt.clamp(min=1)
        mx = h2.masked_fill(~m, -1e9).amax(1)
        mx = torch.where(cnt > 0, mx, torch.zeros_like(mx))
        return torch.cat([mean, mx], 1), split(self.ck(h2)), split(self.cv(h2)), mask

    def cross(self, qin, enc, dec):
        """qin [m,A+E], dec [m] -> attended board vector [m,D]."""
        _, K, V, mask = enc
        m = qin.shape[0]
        nh, dk = self.heads, self.D // self.heads
        q = self.cq(qin).view(m, nh, dk)
        Md = mask[dec]
        score = torch.einsum("mhd,mthd->mht", q, K[dec]) * dk ** -0.5
        score = score.masked_fill(~Md[:, None, :], -1e9)
        c = torch.einsum("mht,mthd->mhd", score.softmax(-1), V[dec]).reshape(m, self.D)
        return torch.where(Md.any(1, keepdim=True), c, torch.zeros_like(c))


class RaceNet(nn.Module):
    def __init__(self, n_cards, S=S_DIM, A=A_DIM, E=E_DIM, H=H, H2=H2, VH=128, card_feats=None, enc_hidden=ENC_HID, board=False):
        """card_feats=None -> legacy ID-embedding net. card_feats=Tensor[n_cards+1, RL_CF] (row 0 zeros) -> card-feature encoder net."""
        super().__init__()
        if board:
            assert card_feats is not None, "board nets use the card-feature encoder"
            H, H2, VH = WIDE, WIDE, WIDE
        self.use_board = bool(board)
        self.dims = dict(S=S, A=A, E=E, H=H, H2=H2)
        self.n_cards = n_cards
        self.use_feats = card_feats is not None
        if self.use_feats:
            cf = torch.as_tensor(card_feats, dtype=torch.float32)
            assert cf.shape[0] == n_cards + 1 and float(cf[0].abs().max()) == 0.0, "card_feats row 0 must be zeros"
            self.register_buffer("card_feats", cf.clone())
            self.card_enc = nn.Sequential(nn.Linear(cf.shape[1], enc_hidden), nn.ReLU(), nn.Linear(enc_hidden, E))
            nn.init.orthogonal_(self.card_enc[0].weight, 2 ** 0.5); nn.init.zeros_(self.card_enc[0].bias)
            nn.init.orthogonal_(self.card_enc[2].weight, 0.5); nn.init.zeros_(self.card_enc[2].bias)
            self.null_emb = nn.Parameter(torch.zeros(E))  # embedding of "no card" (I==0), learned like the legacy emb[0]
        else:
            self.emb = nn.Embedding(n_cards + 1, E)  # row 0 = no card / unknown
            nn.init.normal_(self.emb.weight, std=0.3)
        bx = 3 * B_D if board else 0  # pooled board [mean;max] + per-option cross-attention, appended after the legacy inputs
        vx = 2 * B_D if board else 0
        self.l1 = nn.Linear(S + A + E + bx, H)
        self.l2 = nn.Linear(H, H2)
        self.l3 = nn.Linear(H2, 1)
        self.v1 = nn.Linear(S + vx, VH)
        self.v2 = nn.Linear(VH, 1)
        self.vp_head = nn.Linear(VH, 1)
        nn.init.orthogonal_(self.l1.weight, 2 ** 0.5); nn.init.zeros_(self.l1.bias)
        nn.init.orthogonal_(self.l2.weight, 2 ** 0.5); nn.init.zeros_(self.l2.bias)
        nn.init.orthogonal_(self.l3.weight, 0.01); nn.init.zeros_(self.l3.bias)
        nn.init.orthogonal_(self.v1.weight, 2 ** 0.5); nn.init.zeros_(self.v1.bias)
        nn.init.orthogonal_(self.v2.weight, 1.0); nn.init.zeros_(self.v2.bias)
        nn.init.orthogonal_(self.vp_head.weight, 0.5); nn.init.zeros_(self.vp_head.bias)
        if board:
            self.board = BoardEncoder(A, E)

    def card_table(self):
        """[n_cards+1, E] embeddings of every card (row 0 = learned "no card / hidden")."""
        e = self.card_enc(self.card_feats[1:])
        return torch.cat([self.null_emb.unsqueeze(0), e], 0)

    def encode(self, S, B=None):
        """Board encoding for the decisions in S. B = (BI [n,T] rows, BF [n,T,TF], BM [n,T] bool) or None (no tokens).
        Returns None for nets without a board view."""
        if not self.use_board:
            return None
        n = S.shape[0]
        if B is None:
            B = (torch.zeros((n, 1), dtype=torch.long, device=S.device), torch.zeros((n, 1, B_TF), device=S.device),
                 torch.zeros((n, 1), dtype=torch.bool, device=S.device))
        BI, BF, BM = B
        T = max(1, int(BM.sum(1).max())) if n else 1  # tokens are stored first: trim the padding
        BI, BF, BM = BI[:, :T].long(), BF[:, :T].to(S.dtype), BM[:, :T]
        x = torch.cat([self.card_table()[BI], BF], 2)
        return self.board.encode(x, BM)

    def logits(self, S, O, I, dec, B=None, enc=None):
        """S [n,71] per decision; O [m,53]; I [m] embedding rows; dec [m] decision index (into S) of each option."""
        e = self.card_emb(I)
        parts = [S[dec], O, e]
        if self.use_board:
            enc = enc if enc is not None else self.encode(S, B)
            parts += [enc[0][dec], self.board.cross(torch.cat([O, e], 1), enc, dec)]
        x = torch.cat(parts, dim=1)
        h = F.relu(self.l1(x))
        h = F.relu(self.l2(h))
        return self.l3(h).squeeze(1)

    def card_emb(self, I):
        if self.use_feats:
            # encode only the rows needed; row 0 (no card) uses the learned null_emb
            u, inv = torch.unique(I, return_inverse=True)
            e = self.card_enc(self.card_feats[u])
            e = torch.where((u == 0).unsqueeze(1), self.null_emb.unsqueeze(0).expand_as(e), e)
            return e[inv]
        return self.emb(I)

    def _vin(self, S, B, enc):
        if not self.use_board:
            return S
        enc = enc if enc is not None else self.encode(S, B)
        return torch.cat([S, enc[0]], 1)

    def value(self, S, B=None, enc=None):
        return self.v2(F.relu(self.v1(self._vin(S, B, enc)))).squeeze(1)

    def value_and_aux(self, S, B=None, enc=None):
        h = F.relu(self.v1(self._vin(S, B, enc)))
        return self.v2(h).squeeze(1), self.vp_head(h).squeeze(1)

    # ---------- JSON export / import (row-major [out][in], as rl.js rlLoad expects) ----------
    def export(self, cards, meta=None):
        f = lambda t: [float("%.7g" % x) for x in t.detach().cpu().float().flatten().tolist()]
        if self.use_feats:
            ce = {"cardEnc": {"Wa": f(self.card_enc[0].weight), "ba": f(self.card_enc[0].bias), "Wb": f(self.card_enc[2].weight),
                              "bb": f(self.card_enc[2].bias), "nullEmb": f(self.null_emb), "cf": int(self.card_feats.shape[1], ), "version": CF_VERSION}}
        else:
            ce = {"emb": f(self.emb.weight)}
        if self.use_board:
            b = self.board
            ce["arch"] = "cf2"
            ce["board"] = {"version": B_VERSION, "TF": b.TF, "D": b.D, "heads": b.heads, "FF": b.FF, "maxT": B_MAXT,
                           "Wt": f(b.tok.weight), "bt": f(b.tok.bias), "Wq": f(b.q.weight), "Wk": f(b.k.weight), "Wv": f(b.v.weight),
                           "Wo": f(b.o.weight), "F1": f(b.f1.weight), "f1": f(b.f1.bias), "F2": f(b.f2.weight), "f2": f(b.f2.bias),
                           "Cq": f(b.cq.weight), "cq": f(b.cq.bias), "Ck": f(b.ck.weight), "Cv": f(b.cv.weight)}
        return {
            "dims": {**self.dims, "VH": self.v1.out_features}, "cards": list(cards), **ce,
            "W1": f(self.l1.weight), "b1": f(self.l1.bias),
            "W2": f(self.l2.weight), "b2": f(self.l2.bias), "w3": f(self.l3.weight), "b3": f(self.l3.bias),
            "V1": f(self.v1.weight), "vb1": f(self.v1.bias), "v2": f(self.v2.weight), "vb2": f(self.v2.bias),
            "meta": meta or {},
        }

    def load_policy_json(self, w):
        d = w["dims"]
        assert d["S"] in (48, self.dims["S"]) and d["E"] == self.dims["E"] and d["H"] == self.dims["H"] and d["H2"] == self.dims["H2"]
        with torch.no_grad():
            def put(p, a):
                p.copy_(torch.tensor(a, dtype=p.dtype).view_as(p))
            if "cardEnc" in w:
                assert self.use_feats and w["cardEnc"]["cf"] == self.card_feats.shape[1]
                c = w["cardEnc"]
                put(self.card_enc[0].weight, c["Wa"]); put(self.card_enc[0].bias, c["ba"])
                put(self.card_enc[2].weight, c["Wb"]); put(self.card_enc[2].bias, c["bb"]); put(self.null_emb, c["nullEmb"])
            else:
                assert not self.use_feats, "legacy weights into a feature net: use warmstart"
                put(self.emb.weight, w["emb"])
            assert ("board" in w) == self.use_board, "cf2 weights need a board net (and only cf2 weights)"
            if self.use_board:
                b, c = self.board, w["board"]
                for mod, wk, bk in ((b.tok, "Wt", "bt"), (b.q, "Wq", None), (b.k, "Wk", None), (b.v, "Wv", None), (b.o, "Wo", None),
                                    (b.f1, "F1", "f1"), (b.f2, "F2", "f2"), (b.cq, "Cq", "cq"), (b.ck, "Ck", None), (b.cv, "Cv", None)):
                    put(mod.weight, c[wk])
                    if bk:
                        put(mod.bias, c[bk])
            if d["S"] == self.dims["S"] and d["A"] == self.dims["A"]:
                put(self.l1.weight, w["W1"])
            elif d["A"] in LEGACY_A + (self.dims["A"],):
                w1_old = torch.tensor(w["W1"], dtype=self.l1.weight.dtype).view(self.dims["H"], d["S"] + d["A"] + d["E"])
                self.l1.weight.copy_(expand_l1_weight(w1_old, d["S"], self.dims["S"], d["A"], self.dims["A"], d["E"]))
            else:
                raise AssertionError(f"Unsupported A dim: {d['A']}")
            put(self.l1.bias, w["b1"])
            put(self.l2.weight, w["W2"]); put(self.l2.bias, w["b2"]); put(self.l3.weight, w["w3"]); put(self.l3.bias, w["b3"])


def save_json(w, path):
    with open(path, "w") as fh:
        json.dump(w, fh, separators=(",", ":"))


def load_json(path):
    with open(path) as fh:
        return json.load(fh)


CF_VERSION = 1


def net_from_json(w, card_feats=None):
    net = RaceNet(len(w["cards"]), card_feats=card_feats, board="board" in w)
    net.load_policy_json(w)
    return net


def segment_log_softmax(z, dec, n):
    """Log-softmax of logits z [m] within segments dec [m] (values 0..n-1), without padding."""
    mx = torch.full((n,), -float("inf"), device=z.device, dtype=z.dtype).index_reduce_(0, dec, z, "amax", include_self=True)
    zs = z - mx[dec]
    den = torch.zeros(n, device=z.device, dtype=z.dtype).index_add_(0, dec, zs.exp())
    return zs - den.log()[dec], den


def segment_entropy(logp, dec, n):
    p = logp.exp()
    return -torch.zeros(n, device=logp.device, dtype=logp.dtype).index_add_(0, dec, p * logp)
