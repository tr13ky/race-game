"""Load rollout shards written by rollout.cjs into torch tensors."""
import glob
import json
import os
import zlib
import numpy as np
import torch

FIELDS = [("S", np.float32), ("O", np.float32), ("I", np.int32), ("OF", np.int32), ("K", np.int32),
          ("LP", np.float32), ("R", np.float32), ("T", np.int32), ("GID", np.int32), ("SQ", np.float32),
          ("GID64", np.uint64), ("CYCLE", np.uint32), ("NETITER", np.uint32), ("SIMS", np.uint16),
          ("ROOTQ", np.float32), ("QSTD", np.float32), ("VPM", np.float32),
          ("BN", np.int32), ("BI", np.int32), ("BF", np.float32)]  # BN/BI/BF: cf2 board tokens (count per decision, card row, features)
BOARD_TF, BOARD_MAXT = 20, 48


def load_shard(prefix):
    """prefix = path without extension. Verifies byte length + CRC32 (if present) and returns arrays."""
    with open(prefix + ".json") as fh:
        hdr = json.load(fh)
    with open(prefix + ".bin", "rb") as fh:
        buf = fh.read()
    if "bin_bytes" in hdr and len(buf) != int(hdr["bin_bytes"]):
        raise ValueError(f"byte length mismatch for {prefix}: got {len(buf)}, expected {hdr['bin_bytes']}")
    if "crc32" in hdr:
        got_crc = zlib.crc32(buf) & 0xFFFFFFFF
        exp_crc = int(hdr["crc32"]) & 0xFFFFFFFF
        if got_crc != exp_crc:
            raise ValueError(f"CRC32 mismatch for {prefix}: got {got_crc:#010x}, expected {exp_crc:#010x}")
    N, M, SD, AD = hdr["N"], hdr["M"], hdr["SD"], hdr["AD"]
    out, off = {}, 0
    fmap = dict(FIELDS)
    for f, nb in ((f["name"], f["bytes"]) for f in hdr["fields"]):
        dt = np.dtype(fmap[f])
        if off + nb > len(buf):
            raise ValueError(f"truncated field {f} in {prefix}")
        out[f] = np.frombuffer(buf, dtype=dt, count=nb // dt.itemsize, offset=off)
        off += nb
    if off != len(buf):
        raise ValueError(f"trailing/short bytes in {prefix}: consumed {off} vs {len(buf)}")
    out["S"] = out["S"].reshape(N, SD)
    out["O"] = out["O"].reshape(M, AD)
    if "BN" in out:
        out["BF"] = out["BF"].reshape(-1, BOARD_TF)
        assert len(out["BN"]) == N and int(out["BN"].sum()) == len(out["BI"]) == len(out["BF"])
    assert len(out["OF"]) == N + 1 and out["OF"][-1] == M and len(out["K"]) == N and len(out["I"]) == M
    out.update(N=N, M=M, stats=hdr["stats"], schema_version=hdr.get("schema_version", 1))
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
    for opt_k in ("SQ", "GID64", "CYCLE", "NETITER", "SIMS", "ROOTQ", "QSTD", "VPM"):
        if all(opt_k in s for s in shards):
            d[opt_k] = np.concatenate([s[opt_k] for s in shards])
    if all("BN" in s for s in shards):
        for k in ("BN", "BI", "BF"):
            d[k] = np.concatenate([s[k] for s in shards])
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
    """Load and merge all valid shards in a directory, skipping and logging any bad shards."""
    prefixes = sorted(p[:-5] for p in glob.glob(os.path.join(path, "shard-*.json")))
    shards = []
    for p in prefixes:
        try:
            shards.append(load_shard(p))
        except Exception as exc:
            print(f"[data] WARNING: skipping bad shard {p}: {exc}", flush=True)
    return merge(shards)


def to_torch(d, device="cpu"):
    """Convert merged numpy dict to torch tensors on device. Adds CNT (options per decision) and DEC (decision of each option)."""
    t = {k: torch.from_numpy(np.ascontiguousarray(d[k])).to(device) for k in ("S", "O", "LP", "R")}
    for opt_f in ("SQ", "ROOTQ", "QSTD", "VPM"):
        if opt_f in d:
            t[opt_f] = torch.from_numpy(np.ascontiguousarray(d[opt_f])).to(device)
    for opt_i in ("CYCLE", "NETITER", "SIMS"):
        if opt_i in d:
            t[opt_i] = torch.from_numpy(np.ascontiguousarray(d[opt_i]).astype(np.int64)).to(device)
    if "GID64" in d:
        t["GID64"] = np.ascontiguousarray(d["GID64"])
    for k in ("I", "OF", "K", "T", "GID"):
        t[k] = torch.from_numpy(np.ascontiguousarray(d[k])).to(device).long()
    if "BN" in d:  # pad board tokens to [N, BOARD_MAXT] (tokens first)
        n_tok = d["BN"].astype(np.int64)
        mask = np.arange(BOARD_MAXT)[None, :] < n_tok[:, None]
        bi = np.zeros((d["N"], BOARD_MAXT), np.int64)
        bf = np.zeros((d["N"], BOARD_MAXT, BOARD_TF), np.float32)
        bi[mask] = d["BI"]
        bf[mask] = d["BF"]
        t["BI"], t["BF"], t["BM"] = torch.from_numpy(bi).to(device), torch.from_numpy(bf).to(device), torch.from_numpy(mask).to(device)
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
