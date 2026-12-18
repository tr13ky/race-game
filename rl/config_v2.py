"""Single-source-of-truth config loader & resolved metadata writer for RACE RL v2."""
import copy
import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
DEFAULT_CONFIG_PATH = os.path.join(HERE, "config", "v2.json")


def load_v2_config(path=None):
    p = path or DEFAULT_CONFIG_PATH
    with open(p, "r", encoding="utf-8") as fh:
        return json.load(fh)


def git_info(repo=REPO):
    commit = "unknown"
    dirty = None
    try:
        commit = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=repo, stderr=subprocess.DEVNULL, text=True
        ).strip()
        st = subprocess.check_output(
            ["git", "status", "--porcelain"], cwd=repo, stderr=subprocess.DEVNULL, text=True
        )
        dirty = bool(st.strip())
    except Exception:
        pass
    return {"commit": commit, "dirty": dirty}


def apply_overrides(cfg, overrides=None):
    out = copy.deepcopy(cfg)
    for k, v in (overrides or {}).items():
        if v is None:
            continue
        cur = out
        parts = k.split(".")
        for p in parts[:-1]:
            if p not in cur or not isinstance(cur[p], dict):
                cur[p] = {}
            cur = cur[p]
        cur[parts[-1]] = v
    return out


def write_resolved_config(run_dir, cfg, cli_args=None):
    os.makedirs(run_dir, exist_ok=True)
    payload = {
        "config": cfg,
        "cli_overrides": cli_args or {},
        "git": git_info(),
    }
    out_path = os.path.join(run_dir, "config.resolved.json")
    tmp_path = out_path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp_path, out_path)
    return out_path
