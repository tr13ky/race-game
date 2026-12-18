"""Append-only SQLite store for paired evaluation results and Bradley-Terry ratings."""
import datetime
import json
import os
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB = os.path.join(HERE, "results.sqlite")


def connect_db(db_path=None):
    p = db_path or DEFAULT_DB
    os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
    con = sqlite3.connect(p)
    con.execute("PRAGMA journal_mode=WAL;")
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS eval_runs (
            eval_id TEXT PRIMARY KEY,
            candidate TEXT NOT NULL,
            cand_iter INTEGER,
            settings_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS pair_results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            eval_id TEXT NOT NULL,
            candidate TEXT NOT NULL,
            opponent TEXT NOT NULL,
            seed INTEGER NOT NULL,
            win_a REAL NOT NULL,
            win_b REAL NOT NULL,
            pair_score REAL NOT NULL,
            rounds_a INTEGER NOT NULL,
            rounds_b INTEGER NOT NULL,
            buys_a_n INTEGER NOT NULL,
            buys_b_n INTEGER NOT NULL,
            buys_json TEXT NOT NULL,
            eval_settings_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    con.execute("CREATE INDEX IF NOT EXISTS idx_pair_matchup ON pair_results (candidate, opponent)")
    con.execute("CREATE INDEX IF NOT EXISTS idx_pair_eval ON pair_results (eval_id)")
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS panel_ratings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            eval_id TEXT NOT NULL,
            candidate TEXT NOT NULL,
            cand_iter INTEGER,
            rating REAL NOT NULL,
            ci_low REAL NOT NULL,
            ci_high REAL NOT NULL,
            anchor TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    con.commit()
    return con


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()


def record_eval_run(con, eval_id, candidate, cand_iter, settings):
    ts = now_iso()
    con.execute(
        "INSERT OR IGNORE INTO eval_runs (eval_id, candidate, cand_iter, settings_json, created_at) VALUES (?, ?, ?, ?, ?)",
        (eval_id, candidate, cand_iter, json.dumps(settings, sort_keys=True), ts),
    )
    con.commit()


def record_pairs(con, eval_id, candidate, opponent, pairs, settings):
    ts = now_iso()
    s_json = json.dumps(settings, sort_keys=True)
    rows = [
        (
            eval_id,
            candidate,
            opponent,
            int(pr["seed"]),
            float(pr["win_a"]),
            float(pr["win_b"]),
            float(pr["pair_score"]),
            int(pr.get("rounds_a", 0)),
            int(pr.get("rounds_b", 0)),
            int(pr.get("buys_a_n", 0)),
            int(pr.get("buys_b_n", 0)),
            json.dumps({"a": pr.get("buys_a", {}), "b": pr.get("buys_b", {})}),
            s_json,
            ts,
        )
        for pr in pairs
    ]
    con.executemany(
        """
        INSERT INTO pair_results (
            eval_id, candidate, opponent, seed, win_a, win_b, pair_score,
            rounds_a, rounds_b, buys_a_n, buys_b_n, buys_json, eval_settings_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )
    con.commit()


def fetch_all_pairs(con):
    cur = con.execute("SELECT candidate, opponent, pair_score FROM pair_results")
    return cur.fetchall()


def record_rating(con, eval_id, candidate, cand_iter, rating, ci_low, ci_high, anchor="TRUMP"):
    con.execute(
        "INSERT INTO panel_ratings (eval_id, candidate, cand_iter, rating, ci_low, ci_high, anchor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (eval_id, candidate, cand_iter, float(rating), float(ci_low), float(ci_high), anchor, now_iso()),
    )
    con.commit()


def fetch_rating_history(con):
    cur = con.execute(
        "SELECT eval_id, candidate, cand_iter, rating, ci_low, ci_high, anchor, created_at FROM panel_ratings ORDER BY id ASC"
    )
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]
