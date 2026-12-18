"""Render Bradley-Terry rating curve with 95% CI bands to PNG via headless Chromium."""
import html
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from results_db import connect_db, fetch_rating_history


def build_svg(points, width=960, height=500):
    ml, mr, mt, mb = 75, 35, 50, 65
    pw, ph = width - ml - mr, height - mt - mb
    xs = [p["x"] for p in points]
    ylo = min(p["ci_low"] for p in points)
    yhi = max(p["ci_high"] for p in points)
    pad = max(30.0, (yhi - ylo) * 0.12)
    ymin = min(950.0, ylo - pad)
    ymax = max(1050.0, yhi + pad)
    xmin, xmax = min(xs), max(xs)
    if xmax == xmin:
        xmin -= 100
        xmax += 100

    sx = lambda x: ml + ((x - xmin) / (xmax - xmin)) * pw
    sy = lambda y: mt + ph - ((y - ymin) / (ymax - ymin)) * ph

    poly_top = " ".join(f"{sx(p['x']):.1f},{sy(p['ci_high']):.1f}" for p in points)
    poly_bot = " ".join(f"{sx(p['x']):.1f},{sy(p['ci_low']):.1f}" for p in reversed(points))
    line_pts = " ".join(f"{sx(p['x']):.1f},{sy(p['rating']):.1f}" for p in points)

    grid = []
    step = 50 if (ymax - ymin) <= 500 else 100
    y0 = int(ymin // step) * step
    for yv in range(y0, int(ymax) + step, step):
        if yv < ymin or yv > ymax:
            continue
        yy = sy(yv)
        col = "#94a3b8" if yv == 1000 else "#e2e8f0"
        dash = "4 4" if yv == 1000 else ""
        grid.append(f'<line x1="{ml}" y1="{yy:.1f}" x2="{ml+pw}" y2="{yy:.1f}" stroke="{col}" stroke-dasharray="{dash}" stroke-width="1"/>')
        grid.append(f'<text x="{ml-10}" y="{yy+4:.1f}" text-anchor="end" font-size="12" fill="#475569">{yv}</text>')

    dots = []
    for p in points:
        cx, cy = sx(p["x"]), sy(p["rating"])
        y1, y2 = sy(p["ci_high"]), sy(p["ci_low"])
        dots.append(f'<line x1="{cx:.1f}" y1="{y1:.1f}" x2="{cx:.1f}" y2="{y2:.1f}" stroke="#2563eb" stroke-width="1.5" opacity="0.6"/>')
        dots.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4.5" fill="#1d4ed8" stroke="#fff" stroke-width="1.5"/>')
        lbl = html.escape(p["label"])
        dots.append(f'<text x="{cx:.1f}" y="{cy-9:.1f}" text-anchor="middle" font-size="11" fill="#0f172a">{lbl} ({p["rating"]:.0f})</text>')

    x_ticks = []
    for p in points:
        cx = sx(p["x"])
        x_ticks.append(f'<text x="{cx:.1f}" y="{mt+ph+22}" text-anchor="middle" font-size="11" fill="#475569">{int(p["x"])}</text>')

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" style="background:#ffffff;font-family:Segoe UI,Arial,sans-serif">
  <text x="{width/2}" y="28" text-anchor="middle" font-size="16" font-weight="600" fill="#0f172a">RACE RL Bradley-Terry Rating Curve (Anchor: TRUMP = 1000, 95% Pair-Bootstrap CI)</text>
  <rect x="{ml}" y="{mt}" width="{pw}" height="{ph}" fill="#f8fafc" stroke="#cbd5e1"/>
  {"".join(grid)}
  <polygon points="{poly_top} {poly_bot}" fill="#93c5fd" opacity="0.32"/>
  <polyline points="{line_pts}" fill="none" stroke="#1d4ed8" stroke-width="2.5"/>
  {"".join(dots)}
  {"".join(x_ticks)}
  <text x="{ml+pw/2}" y="{height-14}" text-anchor="middle" font-size="13" fill="#334155">Training Iteration</text>
  <text x="20" y="{mt+ph/2}" transform="rotate(-90 20 {mt+ph/2})" text-anchor="middle" font-size="13" fill="#334155">Bradley-Terry Elo</text>
</svg>'''


def render_curve(out_png, db_path=None):
    con = connect_db(db_path)
    try:
        rows = fetch_rating_history(con)
    finally:
        con.close()
    if not rows:
        return None
    latest_by_name = {}
    for r in rows:
        latest_by_name[r["candidate"]] = {
            "label": r["candidate"],
            "x": float(r["cand_iter"] if r["cand_iter"] is not None else 0),
            "rating": float(r["rating"]),
            "ci_low": float(r["ci_low"]),
            "ci_high": float(r["ci_high"]),
        }
    points = sorted(latest_by_name.values(), key=lambda p: p["x"])
    svg = build_svg(points)
    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    js = """
const fs=require('fs');
const {chromium}=require(process.argv[1]);
const svg=fs.readFileSync(process.argv[2],'utf8');
const out=process.argv[3];
const candidates=[
  'C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe',
  'C:\\\\Program Files (x86)\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe',
  'C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe',
  'C:\\\\Program Files\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe'
];
const exe=process.env.RACE_CHROME||candidates.find(p=>fs.existsSync(p));
(async()=>{
  const b=await chromium.launch({headless:true,executablePath:exe});
  const p=await b.newPage({viewport:{width:960,height:500}});
  await p.setContent('<html><body style="margin:0">'+svg+'</body></html>');
  await p.screenshot({path:out});
  await b.close();
})();
"""
    svg_tmp = out_png + ".svg"
    with open(svg_tmp, "w", encoding="utf-8") as fh:
        fh.write(svg)
    pw_mod = os.path.join(REPO, "rl", "node_modules", "playwright")
    subprocess.check_call(["node", "-e", js, pw_mod, svg_tmp, out_png])
    try:
        os.remove(svg_tmp)
    except OSError:
        pass
    return out_png


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--db", default=None)
    args = ap.parse_args()
    p = render_curve(args.out, args.db)
    print("Wrote rating curve:", p)
