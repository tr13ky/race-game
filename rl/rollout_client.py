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

    def rollout(self, weights, out, games, snap=None, snaps=None, **kw):
        return self.call(cmd="rollout", weights=weights, snap=snap, snaps=snaps, out=out, games=games, **kw)

    def eval(self, weights, games, level="hard", temp=0.3, opp_weights=None, gene=None, opp_gene=None):
        extra = {"opp_weights": opp_weights} if opp_weights else {}
        if gene is not None:
            extra["gene"] = gene
        if opp_gene is not None:
            extra["opp_gene"] = opp_gene
        return self.call(cmd="eval", weights=weights, games=games, level=level, temp=temp, **extra)

    def eval_pairs(self, weights, seeds, level="hard", temp=0.0, opp_weights=None, opp_temp=None, use_best_gene=True, opp_use_best_gene=True, search=False, opp_search=False, search_cfg=None, gene=None, opp_gene=None):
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
        return self.call(cmd="eval_pairs", weights=weights, seeds=list(seeds), level=level, temp=temp, **extra)

    def close(self):
        try:
            if self.proc is not None and self.proc.poll() is None:
                self.proc.stdin.write('{"cmd":"quit"}\n')
                self.proc.stdin.flush()
                self.proc.wait(timeout=10)
        except Exception:
            self._kill()
