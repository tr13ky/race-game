"""Load rollout shards written by rollout.cjs into torch tensors."""
import glob
import json
import os
import numpy as np
import torch

FIELDS = [("S", np.float32), ("O", np.float32), ("I", np.int32), ("OF", np.int32), ("K", np.int32),
          ("LP", np.float32), ("R", np.float32), ("T", np.int32), ("GID", np.int32)]


def load_shard(prefix):
    """prefix = path without extension. Returns dict of numpy arrays plus N, M, stats."""
    with open(prefix + ".json") as fh:
        hdr = json.load(fh)
    with open(prefix + ".bin", "rb") as fh:
        buf = fh.read()
    N, M, SD, AD = hdr["N"], hdr["M"], hdr["SD"], hdr["AD"]
    out, off = {}, 0
    for f, nb in ((f["name"], f["bytes"]) for f in hdr["fields"]):
        dt = dict(FIELDS)[f]
        out[f] = np.frombuffer(buf, dtype=dt, count=nb // 4, offset=off)
        off += nb
    out["S"] = out["S"].reshape(N, SD)
    out["O"] = out["O"].reshape(M, AD)
    assert len(out["OF"]) == N + 1 and out["OF"][-1] == M and len(out["K"]) == N and len(out["I"]) == M
    out.update(N=N, M=M, stats=hdr["stats"])
    return out


def _merge_stats(dst, src):
    for k, v in src.items():
        if isinstance(v, list):
            dst[k] = [a + b for a, b in zip(dst.get(k, [0] * len(v)), v)]
        elif isinstance(v, dict):
            sub = dst.get(k)
            if not isinstance(sub, dict):
                sub = {}
            _merge_stats(sub, v)
            dst[k] = sub
        else:
            dst[k] = dst.get(k, 0) + v


def merge(shards):
    """Concatenate shards (fixing option offsets, making GIDs unique per shard)."""
    shards = [s for s in shards if s["N"] > 0]
    if not shards:
        return None
    N = sum(s["N"] for s in shards)
    M = sum(s["M"] for s in shards)
    d = {k: np.concatenate([s[k] for s in shards]) for k in ("S", "O", "I", "K", "LP", "R", "T")}
    ofs, base, gbase, gids = [np.zeros(1, np.int32)], 0, 0, []
    for s in shards:
        ofs.append(s["OF"][1:] + base)
        base += s["M"]
        gids.append(s["GID"] + gbase)
        gbase += int(s["GID"].max()) + 1
    d["OF"] = np.concatenate(ofs).astype(np.int32)
    d["GID"] = np.concatenate(gids).astype(np.int32)
    d["N"], d["M"] = N, M
    st = {}
    for s in shards:
        _merge_stats(st, s["stats"])
    d["stats"] = st
    return d


def load_dir(path):
    """Load and merge all shards in a directory (e.g. runs/NAME/data/iter-00042)."""
    prefixes = sorted(p[:-5] for p in glob.glob(os.path.join(path, "shard-*.json")))
    return merge([load_shard(p) for p in prefixes])


def to_torch(d, device="cpu"):
    """Convert merged numpy dict to torch tensors on device. Adds CNT (options per decision) and DEC (decision of each option)."""
    t = {k: torch.from_numpy(np.ascontiguousarray(d[k])).to(device) for k in ("S", "O", "LP", "R")}
    for k in ("I", "OF", "K", "T", "GID"):
        t[k] = torch.from_numpy(np.ascontiguousarray(d[k])).to(device).long()
    t["CNT"] = t["OF"][1:] - t["OF"][:-1]
    t["DEC"] = torch.repeat_interleave(torch.arange(d["N"], device=device), t["CNT"])
    t["N"], t["M"], t["stats"] = d["N"], d["M"], d["stats"]
    return t


def iter_run(run_dir):
    """Yield merged numpy datasets for every stored iteration of a run (for offline analysis / BC)."""
    for p in sorted(glob.glob(os.path.join(run_dir, "data", "iter-*"))):
        d = load_dir(p)
        if d is not None:
            yield os.path.basename(p), d
