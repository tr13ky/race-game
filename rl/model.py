"""Policy + value networks for RACE RL, and export/import of the JSON weight format read by rl.js."""
import json
import warnings
import torch
import torch.nn as nn
import torch.nn.functional as F

warnings.filterwarnings('ignore', message='.*index_reduce.*')
S_DIM, A_DIM, E_DIM, H, H2 = 48, 43, 16, 128, 128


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
        nn.init.normal_(self.emb.weight, std=0.3)
        nn.init.orthogonal_(self.l1.weight, 2 ** 0.5); nn.init.zeros_(self.l1.bias)
        nn.init.orthogonal_(self.l2.weight, 2 ** 0.5); nn.init.zeros_(self.l2.bias)
        nn.init.orthogonal_(self.l3.weight, 0.01); nn.init.zeros_(self.l3.bias)
        nn.init.orthogonal_(self.v1.weight, 2 ** 0.5); nn.init.zeros_(self.v1.bias)
        nn.init.orthogonal_(self.v2.weight, 1.0); nn.init.zeros_(self.v2.bias)

    def logits(self, S, O, I, dec):
        """S [n,48] per decision; O [m,43]; I [m] embedding rows; dec [m] decision index (into S) of each option."""
        x = torch.cat([S[dec], O, self.emb(I)], dim=1)
        h = F.relu(self.l1(x))
        h = F.relu(self.l2(h))
        return self.l3(h).squeeze(1)

    def value(self, S):
        return self.v2(F.relu(self.v1(S))).squeeze(1)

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
        assert (d["S"], d["A"], d["E"], d["H"], d["H2"]) == tuple(self.dims[k] for k in ("S", "A", "E", "H", "H2"))
        with torch.no_grad():
            def put(p, a):
                p.copy_(torch.tensor(a, dtype=p.dtype).view_as(p))
            put(self.emb.weight, w["emb"]); put(self.l1.weight, w["W1"]); put(self.l1.bias, w["b1"])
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
