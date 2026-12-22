"""Python wrapper around the rollout.cjs JSON-lines server with 120s read timeout & automatic worker restart."""
import json
import os
import queue
import subprocess
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))


class Rollout:
    def __init__(self, workers=None, chunk=8, node="node", msg_timeout=120.0):
        self._workers_arg = workers
        # VP-to-win target range [lo, hi] (inclusive, uniform per game). Set by cycle_expi via RACE_VP_RANGE from config "vp_range"; unset = engine default (12).
        self.vp_range = None
        _vr = os.environ.get("RACE_VP_RANGE", "").strip()
        if _vr:
            _p = [int(float(x)) for x in _vr.replace(",", " ").split()]
            if len(_p) == 2 and 1 <= _p[0] <= _p[1]:
                self.vp_range = _p
            else:
                _q = [float(x) for x in _vr.replace(",", " ").split()]
                if len(_q) == 3 and 1 <= _q[0] <= _q[1] and 0 < _q[2] <= 1:
                    self.vp_range = [int(_q[0]), int(_q[1]), _q[2]]  # [lo, hi, P(lo)]
        self.free_card = None
        _fc = os.environ.get("RACE_FREE_CARD", "").strip()
        if _fc:
            try:
                _d = json.loads(_fc)
                if isinstance(_d, dict) and float(_d.get("rate", 0) or 0) > 0:
                    self.free_card = _d
            except ValueError:
                pass
        self.personas = None
        _pe = os.environ.get("RACE_PERSONAS", "").strip()
        if _pe:
            try:
                _d = json.loads(_pe)
                if isinstance(_d, dict) and float(_d.get("rate", 0) or 0) > 0:
                    self.personas = _d
            except ValueError:
                pass
        self._chunk = chunk
        self._node = node
        self.msg_timeout = float(msg_timeout)
        self.proc = None
        self._q = queue.Queue()
        self._reader = None
        self.workers = 0
        self._start()

    def _pump(self, stdout, q):
        try:
            for line in iter(stdout.readline, ""):
                q.put(line)
        finally:
            q.put(None)

    def _start(self):
        cmd = [self._node, os.path.join(HERE, "rollout.cjs"), "--chunk", str(self._chunk)]
        if self._workers_arg:
            cmd += ["--workers", str(self._workers_arg)]
        env = dict(os.environ)
        self._q = queue.Queue()
        self.proc = subprocess.Popen(
            cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=sys.stderr, text=True, env=env, cwd=HERE
        )
        self._reader = threading.Thread(target=self._pump, args=(self.proc.stdout, self._q), daemon=True)
        self._reader.start()
        r = self._read()
        if not r.get("ready"):
            raise RuntimeError("rollout server failed to start: %r" % (r,))
        self.workers = r["workers"]

    def _kill(self):
        try:
            if self.proc is not None and self.proc.poll() is None:
                self.proc.kill()
                self.proc.wait(timeout=5)
        except Exception:
            pass

    def restart(self):
        sys.stderr.write("[rollout_client] restarting rollout.cjs worker...\n")
        sys.stderr.flush()
        self._kill()
        self._start()

    def _read(self):
        while True:
            try:
                line = self._q.get(timeout=self.msg_timeout)
            except queue.Empty as exc:
                raise TimeoutError(f"rollout.cjs read timeout after {self.msg_timeout:.1f}s") from exc
            if line is None:
                raise RuntimeError("rollout server exited unexpectedly")
            msg = json.loads(line)
            if msg.get("progress"):
                continue
            return msg

    def call(self, **msg):
        if "vpRange" not in msg and self.vp_range is not None:
            msg["vpRange"] = self.vp_range
        payload = json.dumps(msg) + "\n"
        for attempt in range(2):
            try:
                self.proc.stdin.write(payload)
                self.proc.stdin.flush()
                r = self._read()
                if not r.get("ok"):
                    raise RuntimeError("rollout error: %s" % r.get("error"))
                return r
            except (TimeoutError, BrokenPipeError, OSError, RuntimeError) as exc:
                if "rollout error:" in str(exc) or attempt >= 1:
                    raise
                sys.stderr.write(f"[rollout_client] worker failure ({exc}); restarting and requeuing\n")
                sys.stderr.flush()
                self.restart()

    def cards(self):
        return self.call(cmd="cards")["cards"]

    def card_feats(self, ids=None):
        """Card-feature table from rl.js rlCardFeatTable: returns (torch.FloatTensor [n+1, RL_CF], cards, version)."""
        import torch
        r = self.call(cmd="cardfeat", **({"ids": ids} if ids else {}))
        t = torch.tensor(r["table"], dtype=torch.float32).view(len(r["cards"]) + 1, r["cf"])
        return t, r["cards"], r["version"]

    def rollout(self, weights, out, games, snap=None, snaps=None, **kw):
        # Free-card augmentation config from env RACE_FREE_CARD (JSON; set by cycle_expi from config "free_card"). Training rollouts only: skipped for seeded / matchup runs.
        if "freeCard" not in kw and self.free_card and not kw.get("seeds") and not kw.get("matchups"):
            kw["freeCard"] = self.free_card
        # Persona opponents (env RACE_PERSONAS from config "personas"): training rollouts only, like free_card.
        if "personas" not in kw and self.personas and not kw.get("seeds") and not kw.get("matchups"):
            kw["personas"] = self.personas
        return self.call(cmd="rollout", weights=weights, snap=snap, snaps=snaps, out=out, games=games, **kw)

    def eval(self, weights, games, level="hard", temp=0.3, opp_weights=None, gene=None, opp_gene=None):
        extra = {"opp_weights": opp_weights} if opp_weights else {}
        if gene is not None:
            extra["gene"] = gene
        if opp_gene is not None:
            extra["opp_gene"] = opp_gene
        return self.call(cmd="eval", weights=weights, games=games, level=level, temp=temp, **extra)

    def eval_pairs(self, weights, seeds, level="hard", temp=0.0, opp_weights=None, opp_temp=None, use_best_gene=True, opp_use_best_gene=True, search=False, opp_search=False, search_cfg=None, gene=None, opp_gene=None, persona=None, opp_persona=None):
        extra = {
            "opp_weights": opp_weights,
            "use_best_gene": use_best_gene,
            "opp_use_best_gene": opp_use_best_gene,
            "search": search,
            "opp_search": opp_search,
        }
        if opp_temp is not None:
            extra["opp_temp"] = opp_temp
        if search_cfg is not None:
            extra["searchCfg"] = search_cfg
        if gene is not None:
            extra["gene"] = gene
        if opp_gene is not None:
            extra["opp_gene"] = opp_gene
        if persona:
            extra["persona"] = persona
        if opp_persona:
            extra["opp_persona"] = opp_persona
        return self.call(cmd="eval_pairs", weights=weights, seeds=list(seeds), level=level, temp=temp, **extra)

    def close(self):
        try:
            if self.proc is not None and self.proc.poll() is None:
                self.proc.stdin.write('{"cmd":"quit"}\n')
                self.proc.stdin.flush()
                self.proc.wait(timeout=10)
        except Exception:
            self._kill()
