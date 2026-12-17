"""Python wrapper around the rollout.cjs JSON-lines server."""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


class Rollout:
    def __init__(self, workers=None, chunk=8, node="node"):
        cmd = [node, os.path.join(HERE, "rollout.cjs"), "--chunk", str(chunk)]
        if workers:
            cmd += ["--workers", str(workers)]
        env = dict(os.environ)
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=sys.stderr, text=True, env=env, cwd=HERE)
        r = self._read()
        if not r.get("ready"):
            raise RuntimeError("rollout server failed to start: %r" % (r,))
        self.workers = r["workers"]

    def _read(self):
        line = self.proc.stdout.readline()
        if not line:
            raise RuntimeError("rollout server exited")
        return json.loads(line)

    def call(self, **msg):
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        r = self._read()
        if not r.get("ok"):
            raise RuntimeError("rollout error: %s" % r.get("error"))
        return r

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

    def close(self):
        try:
            if self.proc.poll() is None:
                self.proc.stdin.write('{"cmd":"quit"}\n'); self.proc.stdin.flush()
                self.proc.wait(timeout=10)
        except Exception:
            self.proc.kill()
