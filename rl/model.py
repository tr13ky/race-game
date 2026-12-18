"""Policy + value networks for RACE RL, and export/import of the JSON weight format read by rl.js."""
import json
import warnings
import torch
import torch.nn as nn
import torch.nn.functional as F

warnings.filterwarnings('ignore', message='.*index_reduce.*')
S_DIM, A_DIM, E_DIM, H, H2 = 71, 49, 16, 128, 128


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
    """Upgrade legacy S=48 / A=43 checkpoints seamlessly to S=71, A=49 without losing existing weights."""
    sd = dict(sd)
    w1 = sd.get("l1.weight")
    if w1 is not None and w1.shape[1] != S_DIM + A_DIM + E_DIM:
        in_d = w1.shape[1]
        pair = next(((s, a) for s in (48, S_DIM) for a in (43, A_DIM) if s + a + E_DIM == in_d), None)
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


class RaceNet(nn.Module):
    def __init__(self, n_cards, S=S_DIM, A=A_DIM, E=E_DIM, H=H, H2=H2, VH=128):
        super().__init__()
        self.dims = dict(S=S, A=A, E=E, H=H, H2=H2)
        self.n_cards = n_cards
        self.emb = nn.Embedding(n_cards + 1, E)  # row 0 = no card / unknown
        self.l1 = nn.Linear(S + A + E, H)
        self.l2 = nn.Linear(H, H2)
        self.l3 = nn.Linear(H2, 1)
        self.v1 = nn.Linear(S, VH)
        self.v2 = nn.Linear(VH, 1)
        self.vp_head = nn.Linear(VH, 1)
        nn.init.normal_(self.emb.weight, std=0.3)
        nn.init.orthogonal_(self.l1.weight, 2 ** 0.5); nn.init.zeros_(self.l1.bias)
        nn.init.orthogonal_(self.l2.weight, 2 ** 0.5); nn.init.zeros_(self.l2.bias)
        nn.init.orthogonal_(self.l3.weight, 0.01); nn.init.zeros_(self.l3.bias)
        nn.init.orthogonal_(self.v1.weight, 2 ** 0.5); nn.init.zeros_(self.v1.bias)
        nn.init.orthogonal_(self.v2.weight, 1.0); nn.init.zeros_(self.v2.bias)
        nn.init.orthogonal_(self.vp_head.weight, 0.5); nn.init.zeros_(self.vp_head.bias)

    def logits(self, S, O, I, dec):
        """S [n,48] per decision; O [m,43]; I [m] embedding rows; dec [m] decision index (into S) of each option."""
        x = torch.cat([S[dec], O, self.emb(I)], dim=1)
        h = F.relu(self.l1(x))
        h = F.relu(self.l2(h))
        return self.l3(h).squeeze(1)

    def value(self, S):
        return self.v2(F.relu(self.v1(S))).squeeze(1)

    def value_and_aux(self, S):
        h = F.relu(self.v1(S))
        return self.v2(h).squeeze(1), self.vp_head(h).squeeze(1)

    # ---------- JSON export / import (row-major [out][in], as rl.js rlLoad expects) ----------
    def export(self, cards, meta=None):
        f = lambda t: [float("%.7g" % x) for x in t.detach().cpu().float().flatten().tolist()]
        return {
            "dims": {**self.dims, "VH": self.v1.out_features}, "cards": list(cards),
            "emb": f(self.emb.weight), "W1": f(self.l1.weight), "b1": f(self.l1.bias),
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
            put(self.emb.weight, w["emb"])
            if d["S"] == self.dims["S"] and d["A"] == self.dims["A"]:
                put(self.l1.weight, w["W1"])
            elif d["A"] in (43, self.dims["A"]):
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


def net_from_json(w):
    net = RaceNet(len(w["cards"]))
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
