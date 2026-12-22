"""Compact compressed .npz (and .jsonl fallback) replay buffer (Schema v2) for ISMCTS distillation."""
import hashlib
import json
import os
import struct
import numpy as np

SCHEMA_VERSION = 2
S_DIM = 71
A_DIM = 53
MAX_OPT = 64
BOARD_TF, BOARD_MAXT = 20, 48
PHASE_NAMES = {0: "lay", 1: "buy", 2: "target", 3: "district", 4: "activate", 5: "choose", 6: "vote"}


def _decode_gid64(val):
    if isinstance(val, (list, tuple, np.ndarray)):
        lo = int(val[0]) & 0xFFFFFFFF
        hi = int(val[1]) & 0xFFFFFFFF if len(val) > 1 else 0
        return (hi << 32) | lo
    if val is None:
        return 0
    return int(val) & 0xFFFFFFFFFFFFFFFF


def hash64(game_id):
    raw = struct.pack("<Q", int(game_id) & 0xFFFFFFFFFFFFFFFF)
    dig = hashlib.blake2b(raw, digest_size=8).digest()
    return struct.unpack("<Q", dig)[0]


def split_bucket(game_id):
    return int(hash64(game_id) % 100)


def split_name(game_id):
    b = split_bucket(game_id)
    if b < 70:
        return "train"
    if b < 85:
        return "val"
    return "test"


def split_indices(game_ids):
    """Deterministically partition sample indices 70/15/15 by game_id (no game_id ever crosses splits)."""
    gids = np.asarray(game_ids, dtype=np.uint64)
    uniq, inv = np.unique(gids, return_inverse=True)
    buckets = np.array([split_bucket(int(g)) for g in uniq], dtype=np.int32)[inv]
    tr = np.nonzero(buckets < 70)[0]
    va = np.nonzero((buckets >= 70) & (buckets < 85))[0]
    te = np.nonzero(buckets >= 85)[0]
    return tr, va, te


def compute_sample_weights(cycles, phases, half_life=3.0):
    """Exponential age weight 0.5^(age_in_cycles / half_life), normalized per phase (mean=1.0)."""
    cyc = np.asarray(cycles, dtype=np.float64)
    ph = np.asarray(phases, dtype=np.int32)
    n = len(cyc)
    if n == 0:
        return np.ones((0,), dtype=np.float32)
    max_c = float(cyc.max())
    age = np.maximum(0.0, max_c - cyc)
    hl = max(1e-6, float(half_life))
    raw = np.maximum(1e-6, np.power(0.5, age / hl))
    out = np.ones((n,), dtype=np.float64)
    for p in np.unique(ph):
        m = ph == p
        w = raw[m]
        mu = float(w.mean())
        out[m] = (w / mu) if mu > 0 else 1.0
    return out.astype(np.float32)


def samples_to_arrays(samples, max_opt=MAX_OPT, s_dim=S_DIM, a_dim=A_DIM):
    n = len(samples)
    S = np.zeros((n, s_dim), dtype=np.float32)
    O = np.zeros((n, max_opt, a_dim), dtype=np.float32)
    I = np.zeros((n, max_opt), dtype=np.int32)
    legal_mask = np.zeros((n, max_opt), dtype=bool)
    visit_counts = np.zeros((n, max_opt), dtype=np.float32)
    z = np.zeros((n,), dtype=np.float32)
    player_id = np.zeros((n,), dtype=np.uint8)
    phase = np.zeros((n,), dtype=np.uint8)
    turn = np.zeros((n,), dtype=np.uint16)
    game_id = np.zeros((n,), dtype=np.uint64)
    cycle = np.zeros((n,), dtype=np.uint32)
    net_iter = np.zeros((n,), dtype=np.uint32)
    sims = np.zeros((n,), dtype=np.uint16)
    root_q = np.full((n,), 0.5, dtype=np.float32)
    q_std = np.zeros((n,), dtype=np.float32)
    q_gap = np.full((n,), -1.0, dtype=np.float32)
    vp_margin = np.zeros((n,), dtype=np.float32)

    for idx, d in enumerate(samples):
        S[idx] = np.asarray(d["s"], dtype=np.float32)[:s_dim]
        opts = d["o"]
        k = min(max_opt, len(opts))
        if k > 0:
            O[idx, :k] = np.asarray(opts[:k], dtype=np.float32)[:, :a_dim]
            I[idx, :k] = np.asarray(d["ci"][:k], dtype=np.int32)
            legal_mask[idx, :k] = True
            visit_counts[idx, :k] = np.asarray(d["vc"][:k], dtype=np.float32)
        z[idx] = float(d["z"])
        player_id[idx] = int(d.get("pid", 0))
        phase[idx] = int(d.get("ph", 0))
        turn[idx] = int(d.get("turn", 0))
        gid_raw = d.get("gid64") if "gid64" in d else d.get("game_id", 0)
        game_id[idx] = _decode_gid64(gid_raw)
        cycle[idx] = int(d.get("cyc", d.get("cycle", 0)))
        net_iter[idx] = int(d.get("ni", d.get("net_iter", 0)))
        sims[idx] = int(min(65535, max(0, int(d.get("sims", 0)))))
        rq = d.get("rq", d.get("root_q", 0.5))
        root_q[idx] = 0.5 if rq is None else float(rq)
        q_std[idx] = float(d.get("qs", d.get("q_std", 0.0)))
        qg = d.get("qg", d.get("q_gap", -1.0))
        q_gap[idx] = -1.0 if qg is None else float(qg)
        vp_margin[idx] = float(d.get("vpm", d.get("vp_margin", 0.0)))

    out = {
        "schema_version": np.array([SCHEMA_VERSION], dtype=np.int32),
        "S": S,
        "O": O,
        "I": I,
        "legal_mask": legal_mask,
        "visit_counts": visit_counts,
        "z": z,
        "player_id": player_id,
        "phase": phase,
        "turn": turn,
        "game_id": game_id,
        "cycle": cycle,
        "net_iter": net_iter,
        "sims": sims,
        "root_q": root_q,
        "q_std": q_std,
        "q_gap": q_gap,
        "vp_margin": vp_margin,
    }
    if any("bi" in d for d in samples):  # cf2 board tokens
        BN = np.zeros((n,), dtype=np.int16)
        BI = np.zeros((n, BOARD_MAXT), dtype=np.int16)
        BF = np.zeros((n, BOARD_MAXT, BOARD_TF), dtype=np.float16)
        for idx, d in enumerate(samples):
            k = min(BOARD_MAXT, len(d.get("bi") or []))
            if k:
                BN[idx] = k
                BI[idx, :k] = d["bi"][:k]
                BF[idx, :k] = np.asarray(d["bf"], dtype=np.float32).reshape(-1, BOARD_TF)[:k]
        out.update(BN=BN, BI=BI, BF=BF)
    return out


def _zero_board(arr):
    n = len(arr["z"])
    arr["BN"] = np.zeros((n,), dtype=np.int16)
    arr["BI"] = np.zeros((n, BOARD_MAXT), dtype=np.int16)
    arr["BF"] = np.zeros((n, BOARD_MAXT, BOARD_TF), dtype=np.float16)


def _reconstruct_v1_game_ids(arr):
    n = len(arr["z"])
    gids = np.zeros((n,), dtype=np.uint64)
    if n == 0:
        return gids
    pid = arr["player_id"]
    turn = arr["turn"]
    cur_gid = 0
    for i in range(n):
        if i == 0 or int(pid[i]) != int(pid[i - 1]) or int(turn[i]) < int(turn[i - 1]):
            tag = f"v1_migrated_game:{i}:{int(pid[i])}:{int(turn[i])}".encode("utf-8")
            dig = hashlib.blake2b(tag, digest_size=8).digest()
            cur_gid = struct.unpack("<Q", dig)[0] or (i + 1)
        gids[i] = cur_gid
    return gids


def upgrade_arrays_to_v2(arr):
    if "schema_version" in arr and int(np.asarray(arr["schema_version"]).flat[0]) >= SCHEMA_VERSION and "game_id" in arr and "q_gap" in arr:
        return arr
    n = len(arr["z"])
    out = dict(arr)
    out["schema_version"] = np.array([SCHEMA_VERSION], dtype=np.int32)
    if "game_id" not in out:
        out["game_id"] = _reconstruct_v1_game_ids(out)
    if "cycle" not in out:
        out["cycle"] = np.zeros((n,), dtype=np.uint32)
    if "net_iter" not in out:
        out["net_iter"] = np.zeros((n,), dtype=np.uint32)
    if "sims" not in out:
        out["sims"] = np.zeros((n,), dtype=np.uint16)
    if "root_q" not in out:
        out["root_q"] = np.full((n,), 0.5, dtype=np.float32)
    if "q_std" not in out:
        out["q_std"] = np.zeros((n,), dtype=np.float32)
    if "q_gap" not in out:
        out["q_gap"] = np.full((n,), -1.0, dtype=np.float32)
    if "vp_margin" not in out:
        out["vp_margin"] = np.zeros((n,), dtype=np.float32)
    return out


def _select_rows(arr, keep_idx):
    out = {}
    for k, v in arr.items():
        if k == "schema_version":
            out[k] = np.array([SCHEMA_VERSION], dtype=np.int32)
        else:
            out[k] = v[keep_idx]
    return out


def deduplicate_arrays(arr):
    """Drop exact duplicate (S, I, legal_mask) rows within the same game_id, keeping first occurrence."""
    n = len(arr["z"])
    if n <= 1:
        return arr, 0
    seen = set()
    keep = []
    S = np.ascontiguousarray(arr["S"])
    I = np.ascontiguousarray(arr["I"])
    M = np.ascontiguousarray(arr["legal_mask"])
    gids = arr["game_id"]
    for i in range(n):
        h = hashlib.blake2b(digest_size=16)
        h.update(S[i].tobytes())
        h.update(I[i].tobytes())
        h.update(M[i].tobytes())
        key = (int(gids[i]), h.digest())
        if key not in seen:
            seen.add(key)
            keep.append(i)
    if len(keep) == n:
        return arr, 0
    return _select_rows(arr, np.array(keep, dtype=np.int64)), n - len(keep)


def evict_whole_games(arr, max_samples):
    """Evict whole games in FIFO order by (cycle, game_id) until len(z) <= max_samples."""
    n = len(arr["z"])
    if not max_samples or max_samples <= 0 or n <= max_samples:
        return arr, 0
    gids = arr["game_id"]
    cycles = arr["cycle"]
    uniq_gids, inv, counts = np.unique(gids, return_inverse=True, return_counts=True)
    min_cycles = np.full(len(uniq_gids), np.iinfo(np.uint64).max, dtype=np.uint64)
    np.minimum.at(min_cycles, inv, cycles.astype(np.uint64))

    order = sorted(range(len(uniq_gids)), key=lambda j: (int(min_cycles[j]), int(uniq_gids[j])))
    tot = n
    drop_games = set()
    evicted_games = 0
    for j in order:
        if tot <= max_samples or len(drop_games) >= len(uniq_gids) - 1:
            break
        drop_games.add(int(uniq_gids[j]))
        tot -= int(counts[j])
        evicted_games += 1
    if not drop_games:
        return arr, 0
    keep_mask = ~np.isin(gids, np.fromiter(drop_games, dtype=np.uint64))
    return _select_rows(arr, np.nonzero(keep_mask)[0]), evicted_games


def _save_npz_atomic(path, arr):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp.npz"
    with open(tmp, "wb") as fh:
        np.savez_compressed(fh, **arr)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def load_buffer(path):
    if path.endswith(".jsonl"):
        samples = []
        with open(path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line:
                    samples.append(json.loads(line))
        return samples_to_arrays(samples)
    with np.load(path, allow_pickle=False) as d:
        arr = {k: d[k] for k in d.files}
    arr = upgrade_arrays_to_v2(arr)
    if arr["O"].shape[2] < A_DIM:  # older option width: new (appended) features are zero
        arr["O"] = np.pad(arr["O"], ((0, 0), (0, 0), (0, A_DIM - arr["O"].shape[2])), mode="constant")
    return arr


def migrate_v1_to_v2(path, backup=True):
    """One-off migration of a legacy v1 .npz buffer to Schema v2."""
    with np.load(path, allow_pickle=False) as d:
        raw = {k: d[k] for k in d.files}
    already_v2 = ("schema_version" in raw and int(np.asarray(raw["schema_version"]).flat[0]) >= SCHEMA_VERSION and "game_id" in raw)
    if already_v2:
        return {"migrated": False, **validate_buffer(path)}
    if backup:
        bak = path[:-4] + ".v1.bak.npz"
        if not os.path.exists(bak):
            _save_npz_atomic(bak, raw)
    v2 = upgrade_arrays_to_v2(raw)
    v2, dropped_dups = deduplicate_arrays(v2)
    _save_npz_atomic(path, v2)
    info = validate_buffer(path)
    info["migrated"] = True
    info["dropped_dups"] = dropped_dups
    return info


def append_to_buffer(path, samples, max_samples=None, deduplicate=True, evict_by="game_id"):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    if path.endswith(".jsonl"):
        lines = [json.dumps(s, separators=(",", ":")) + "\n" for s in samples]
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as fh:
                prev = fh.readlines()
            lines = prev + lines
        if max_samples and max_samples > 0 and len(lines) > max_samples:
            lines = lines[-max_samples:]
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.writelines(lines)
        os.replace(tmp, path)
        return len(lines)

    new_arr = samples_to_arrays(samples)
    if os.path.exists(path):
        old_arr = load_buffer(path)
        if old_arr["S"].shape[1] != new_arr["S"].shape[1] or old_arr["O"].shape[2] != new_arr["O"].shape[2]:
            bak = path[:-4] + f".s{old_arr['S'].shape[1]}.bak.npz"
            if not os.path.exists(bak):
                os.replace(path, bak)
            merged = new_arr
        else:
            if ("BN" in old_arr) != ("BN" in new_arr):
                _zero_board(old_arr if "BN" not in old_arr else new_arr)
            merged = {"schema_version": np.array([SCHEMA_VERSION], dtype=np.int32)}
            for k in new_arr:
                if k == "schema_version":
                    continue
                merged[k] = np.concatenate([old_arr[k], new_arr[k]], axis=0)
    else:
        merged = new_arr

    if deduplicate:
        merged, _ = deduplicate_arrays(merged)
    if max_samples and max_samples > 0 and len(merged["z"]) > max_samples:
        if evict_by == "game_id" and "game_id" in merged:
            merged, _ = evict_whole_games(merged, max_samples)
        else:
            merged = _select_rows(merged, slice(-max_samples, None))

    _save_npz_atomic(path, merged)
    return int(len(merged["z"]))


def validate_buffer(path):
    buf = load_buffer(path)
    n = int(len(buf["z"]))
    assert n > 0, "Buffer is empty"
    for k in ("S", "O", "visit_counts", "z", "root_q", "q_std", "q_gap", "vp_margin"):
        assert np.all(np.isfinite(buf[k])), f"Non-finite values in {k}"
    mask = buf["legal_mask"]
    vc = buf["visit_counts"]
    assert np.all(vc >= 0), "Negative visit counts"
    assert np.all(vc[~mask] == 0), "Nonzero visit counts outside legal_mask!"
    assert np.all(mask.sum(axis=1) >= 2), "Found trivial single-option sample in buffer"
    assert np.all(vc.sum(axis=1) > 0), "Found sample with zero total visits"
    z = buf["z"]
    assert np.all((z >= -1.0) & (z <= 1.0)), "Outcome z outside [-1, 1]"

    tr, va, te = split_indices(buf["game_id"])
    g_tr = set(map(int, buf["game_id"][tr]))
    g_va = set(map(int, buf["game_id"][va]))
    g_te = set(map(int, buf["game_id"][te]))
    assert not (g_tr & g_va) and not (g_tr & g_te) and not (g_va & g_te), "game_id split overlap!"

    wins = int((z > 0.5).sum())
    losses = int((z < -0.5).sum())
    draws = int(((z >= -0.5) & (z <= 0.5)).sum())
    phases = {PHASE_NAMES.get(int(p), str(p)): int((buf["phase"] == p).sum()) for p in np.unique(buf["phase"])}
    sv = int(np.asarray(buf.get("schema_version", [1])).flat[0])
    return {
        "schema_version": sv,
        "samples": n,
        "games": int(len(np.unique(buf["game_id"]))),
        "splits": {"train": int(len(tr)), "val": int(len(va)), "test": int(len(te))},
        "wins": wins,
        "losses": losses,
        "draws": draws,
        "phases": phases,
    }
