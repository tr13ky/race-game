"""Card value + pair-synergy analysis from free-card training games (single + pair mode).

Input : free_card_games.jsonl (one line per augmented game; see rl.js rlRollout freeGames).
  single mode (no "mode" field): cardA -> seat seatA, cardB (same cost) -> other seat.
  pair mode  ("mode":"pair")   : P=[X,Y] -> seat seatP, Q=[X',Y'] -> other seat; cardA/cardB = X/X' (kept for old single-card analyses).
Model : y = 1 if the seat holding A/P wins (winner==seatA). Oriented from that seat's view:
  logit P(y) = b0 + b_seat*(+1 if seatA==0 else -1) + opp-type offsets
             + sum_{c in mine} v_c - sum_{c in theirs} v_c
             + s_pair(mine)       (P-side pairs only, with >= --min-pair-games games)
L2-regularised (lam_card on v, lam_pair on s, stronger), fit by Newton on the sparse design (dense Hessian, numpy only).
Std errors from the inverse penalised Hessian (approximate; shrinkage makes them optimistic for weak pairs).
Output: reports/card-synergy-latest.md; with --export also a JSON table (rl/data/synergy.json, used by the "combo" persona in rl.js; the dedicated-run table was
built with --min-pair-games 1 --lam-card 0.5 --lam-pair 1.0).  Usage: python rl/eval/synergy.py [--games PATH] [--out PATH] [--min-pair-games 3]
"""
import argparse, json, os, sys
from collections import Counter, defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))


def load(path):
    G = []
    with open(path, encoding="utf8") as f:
        for ln in f:
            ln = ln.strip()
            if not ln:
                continue
            try:
                d = json.loads(ln)
            except ValueError:
                continue
            if d.get("winner") not in (0, 1) or d.get("hung"):
                continue
            if d.get("mode") == "pair":
                mine, theirs, seat = list(d["P"]), list(d["Q"]), d["seatP"]
            else:
                mine, theirs, seat = [d["cardA"]], [d["cardB"]], d["seatA"]
            G.append(dict(mine=mine, theirs=theirs, seat=seat, y=1.0 if d["winner"] == seat else 0.0,
                          opp=d.get("oppType") or "?", pair=d.get("mode") == "pair"))
    return G


def pk(x, y):
    return x + "|" + y if x < y else y + "|" + x


def fit(G, min_pair_games, lam_card, lam_pair, max_pairs=20000, iters=40):
    cards = sorted({c for g in G for c in g["mine"] + g["theirs"]})
    cidx = {c: i for i, c in enumerate(cards)}
    pair_games = Counter()
    for g in G:
        if len(g["mine"]) == 2:  # interactions are modelled for the P-side pair only: the opponent's same-cost pair is random filler, and its interaction would be collinear with the card values of small cost groups
            pair_games[pk(*g["mine"])] += 1
    pairs = [p for p, n in pair_games.most_common() if n >= min_pair_games][:max_pairs]
    pidx = {p: i for i, p in enumerate(pairs)}
    opps = sorted({g["opp"] for g in G})
    # columns: [b0, seat, opp dummies (all but first)] [cards] [pairs]
    nbase = 2 + len(opps) - 1
    oc = {o: i for i, o in enumerate(opps[1:])}
    c0, p0 = nbase, nbase + len(cards)
    P = p0 + len(pairs)
    rows = []
    for g in G:
        r = {0: 1.0, 1: 1.0 if g["seat"] == 0 else -1.0}
        if g["opp"] in oc:
            r[2 + oc[g["opp"]]] = 1.0
        for sgn, side in ((1.0, g["mine"]), (-1.0, g["theirs"])):
            for c in side:
                r[c0 + cidx[c]] = r.get(c0 + cidx[c], 0.0) + sgn
            if len(side) == 2 and sgn > 0:
                j = pidx.get(pk(*side))
                if j is not None:
                    r[p0 + j] = r.get(p0 + j, 0.0) + sgn
        rows.append(r)
    n = len(rows)
    K = max(len(r) for r in rows)
    ci = np.full((n, K), P, dtype=np.int64)  # padding column P (dropped)
    cv = np.zeros((n, K))
    for i, r in enumerate(rows):
        for k, (j, v) in enumerate(r.items()):
            ci[i, k] = j
            cv[i, k] = v
    y = np.array([g["y"] for g in G])
    lam = np.zeros(P)
    lam[:nbase] = 1e-4
    lam[c0:p0] = lam_card
    lam[p0:] = lam_pair
    w = np.zeros(P + 1)

    def eta(wv):
        return (wv[ci] * cv).sum(1)

    def nll(wv):
        e = eta(wv)
        return float(np.sum(np.logaddexp(0, e) - y * e) + 0.5 * np.sum(lam * wv[:P] ** 2))

    cur = nll(w)
    H = None
    for _ in range(iters):
        e = eta(w)
        p = 1 / (1 + np.exp(-e))
        grad = np.zeros(P + 1)
        np.add.at(grad, ci, cv * (p - y)[:, None])
        grad = grad[:P] + lam * w[:P]
        W = p * (1 - p)
        if P - p0 <= 4500:  # exact dense Newton
            H = np.zeros((P + 1, P + 1))
            for a in range(K):
                for b in range(K):
                    np.add.at(H, (ci[:, a], ci[:, b]), W * cv[:, a] * cv[:, b])
            H = H[:P, :P] + np.diag(lam)
            step = np.linalg.solve(H, grad)
        else:  # many pair terms: pair-pair Hessian block approximated by its diagonal (Schur complement on the base+card block)
            Hcc = np.zeros((p0 + 1, p0 + 1)); Hpc = np.zeros((P - p0, p0 + 1)); Dp = np.zeros(P + 1)
            for a in range(K):
                for b in range(K):
                    ia, ib = ci[:, a], ci[:, b]; v = W * cv[:, a] * cv[:, b]
                    ma, mb = ia < p0, ib < p0
                    m = ma & mb
                    np.add.at(Hcc, (ia[m], ib[m]), v[m])
                    m = (~ma) & (ia < P) & mb
                    np.add.at(Hpc, (ia[m] - p0, ib[m]), v[m])
                    if a == b:
                        m = (~ma) & (ia < P)
                        np.add.at(Dp, ia[m], v[m])
            Hcc = Hcc[:p0, :p0] + np.diag(lam[:p0]); Hpc = Hpc[:, :p0]; D = Dp[p0:P] + lam[p0:]
            gc, gp = grad[:p0], grad[p0:]
            Sc = Hcc - (Hpc / D[:, None]).T @ Hpc
            sc = np.linalg.solve(Sc, gc - Hpc.T @ (gp / D))
            step = np.concatenate([sc, (gp - Hpc @ sc) / D])
            H = None
        t = 1.0
        while t > 1e-4:
            w2 = w.copy()
            w2[:P] -= t * step
            new = nll(w2)
            if new <= cur + 1e-9:
                break
            t /= 2
        else:
            break
        done = abs(cur - new) < 1e-6 * max(1.0, abs(cur))
        w, cur = w2, new
        if done:
            break
    if H is not None:
        se = np.sqrt(np.maximum(np.diag(np.linalg.inv(H)), 0))
    else:  # diagonal-pair approximation (see above); se of pair j = sqrt([H^-1]_jj) via Schur complement
        Sinv = np.linalg.inv(Sc)
        se_c = np.sqrt(np.maximum(np.diag(Sinv), 0))
        Hd = Hpc / D[:, None]
        var_p = 1 / D + np.einsum('ij,jk,ik->i', Hd, Sinv, Hd)
        se = np.concatenate([se_c, np.sqrt(np.maximum(var_p, 0))])
    cg = Counter()
    for g in G:
        for c in g["mine"] + g["theirs"]:
            cg[c] += 1
    return dict(cards=cards, pairs=pairs, w=w[:P], se=se, c0=c0, p0=p0, nbase=nbase, opps=opps, pair_games=pair_games, card_games=cg, nll=cur)


def export_table(m, path, z, min_n, n_games):
    w, se, c0, p0 = m["w"], m["se"], m["c0"], m["p0"]
    base = {c: round(float(w[c0 + i]), 3) for i, c in enumerate(m["cards"])}
    pairs = {p: round(float(w[p0 + i]), 3) for i, p in enumerate(m["pairs"])
             if m["pair_games"][p] >= min_n and abs(w[p0 + i]) > z * se[p0 + i]}
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf8") as f:
        json.dump({"games": n_games, "min_n": min_n, "z": z, "cards": base, "pairs": pairs}, f, separators=(",", ":"), sort_keys=True)
    os.replace(path + ".tmp", path)
    print("wrote", path, "| base", len(base), "| pairs", len(pairs))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", default="E:/race-rl/runs/cf1/free_card_games.jsonl")
    ap.add_argument("--out", default=os.path.join(REPO, "reports", "card-synergy-latest.md"))
    ap.add_argument("--min-pair-games", type=int, default=3, help="N: pairs need >=N games (either side) to get an interaction term")
    ap.add_argument("--lam-card", type=float, default=2.0)
    ap.add_argument("--lam-pair", type=float, default=8.0)
    ap.add_argument("--top", type=int, default=25)
    ap.add_argument("--n-shop-cards", type=int, default=139)
    ap.add_argument("--export", default=None, help='also write a compact JSON table {cards:{id:value}, pairs:{"a|b":interaction}} for the combo AI persona')
    ap.add_argument("--export-z", type=float, default=1.5, help="export pairs with |interaction| > z*se")
    ap.add_argument("--export-min-n", type=int, default=20, help="export pairs with >= n games as P")
    a = ap.parse_args()
    G = load(a.games)
    if not G:
        sys.exit("no usable games in " + a.games)
    m = fit(G, a.min_pair_games, a.lam_card, a.lam_pair)
    w, se, c0, p0 = m["w"], m["se"], m["c0"], m["p0"]
    if a.export:
        export_table(m, a.export, a.export_z, a.export_min_n, len(G))
    nP = sum(g["pair"] for g in G)
    L = []
    L.append("# Card value and pair synergy (free-card games)\n")
    L.append(f"Source: `{a.games}`. Games used: {len(G)} ({nP} pair-mode, {len(G)-nP} single-mode). Orientation: outcome is the win of the seat holding card A / pair P. "
             f"Penalised logistic fit, lam_card={a.lam_card}, lam_pair={a.lam_pair}, interaction terms for pairs with >= {a.min_pair_games} games ({len(m['pairs'])} terms). Values are logits (1.0 ~ +25 pts win prob near 50%).\n")
    ob = {o: (sum(g['y'] for g in G if g['opp'] == o) / max(1, sum(1 for g in G if g['opp'] == o)), sum(1 for g in G if g['opp'] == o)) for o in m["opps"]}
    L.append("Raw P-side winrate by opponent type: " + ", ".join(f"{o} {v[0]:.3f} (n={v[1]})" for o, v in ob.items()) + f". Seat coefficient {w[1]:+.3f}, intercept {w[0]:+.3f}.\n")
    # coverage
    pp = Counter()
    pe = Counter()
    for g in G:
        if g["pair"]:
            pp[pk(*g["mine"])] += 1
        for side in (g["mine"], g["theirs"]):
            if len(side) == 2:
                pe[pk(*side)] += 1
    tot = a.n_shop_cards * (a.n_shop_cards - 1) // 2
    L.append("## Coverage\n")
    L.append(f"Total possible shop pairs: {tot}.\n")
    L.append("| games per pair | pairs assigned as P | pairs seen on either side |\n|---|---|---|")
    for t in (1, 10, 30):
        L.append(f"| >= {t} | {sum(1 for v in pp.values() if v >= t)} ({100*sum(1 for v in pp.values() if v >= t)/tot:.1f}%) | {sum(1 for v in pe.values() if v >= t)} ({100*sum(1 for v in pe.values() if v >= t)/tot:.1f}%) |")
    L.append(f"\nDistinct cards seen: {len(m['cards'])}.\n")
    # card values
    cv = sorted(((m["cards"][i], w[c0 + i], se[c0 + i], m["card_games"][m["cards"][i]]) for i in range(len(m["cards"]))), key=lambda r: -r[1])
    L.append("## Card values (logit effect of holding the card, vs same-cost opponent card)\n")
    for title, rows in (("Top 20", cv[:20]), ("Bottom 20", cv[-20:][::-1] if len(cv) > 20 else [])):
        L.append(f"### {title}\n\n| card | value | se | games |\n|---|---|---|---|")
        for c, v, s, n in rows:
            L.append(f"| {c} | {v:+.3f} | {s:.3f} | {n} |")
        L.append("")
    # synergies
    sy = sorted(((m["pairs"][i], w[p0 + i], se[p0 + i], m["pair_games"][m["pairs"][i]]) for i in range(len(m["pairs"]))), key=lambda r: -r[1])
    L.append("## Pair synergy (interaction beyond the sum of the two card values; logit)\n")
    if not sy:
        L.append(f"No pair has >= {a.min_pair_games} games yet.\n")
    for title, rows in (("Top positive", [r for r in sy if r[1] > 0][:a.top]), ("Top negative", [r for r in sy[::-1] if r[1] < 0][:a.top])):
        L.append(f"### {title} ({a.top})\n\n| pair | synergy | se | z | games |\n|---|---|---|---|---|")
        for p, v, s, n in rows:
            L.append(f"| {p.replace('|', ' + ')} | {v:+.3f} | {s:.3f} | {v/s if s>0 else 0:+.1f} | {n} |")
        L.append("")
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w", encoding="utf8") as f:
        f.write("\n".join(L) + "\n")
    print("wrote", a.out, "| games", len(G), "| cards", len(m["cards"]), "| pair terms", len(m["pairs"]))


if __name__ == "__main__":
    main()
