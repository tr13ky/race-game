#!/usr/bin/env python3
"""Record the campaign's voice lines with Kokoro TTS, offline.

Setup (once; needs ffmpeg on PATH; nothing is added to the repo):
  python3 -m venv /tmp/kokoro-venv
  /tmp/kokoro-venv/bin/pip install kokoro-onnx soundfile
  mkdir -p /tmp/kokoro && cd /tmp/kokoro
  B=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
  curl -LO $B/kokoro-v1.0.onnx -LO $B/voices-v1.0.bin      (or kokoro-v1.0.int8.onnx, 92 MB)
Run (from anywhere):
  /tmp/kokoro-venv/bin/python tools/campaign-voice.py [--voice am_michael] [--speed 1.05]
      [--models /tmp/kokoro] [--force] [--dry-run]

Reads ui/src/campaign/rounds.json and every draft in ui/src/campaign/drafts/, either kind of campaign (--file: just that
one, and nothing is deleted): every non-empty story.opening page and every
fight's lines (rounds[].lines, or nodes[].lines), and in a branching campaign the pages of every scene and ending
and the pages before every puzzle (choices are not read out). It writes
audio/campaign/<key>.mp3 (mono 64 kbps, -16 LUFS) plus index.json, where key is the first
12 hex of sha256 of the exact line text. Existing files are kept and files for lines that
no longer exist are deleted. After changing --voice or --speed (or how spoken() reads
a word, for lines that hold it), add --force or delete those files first.
Default voice: am_michael at speed 1.05 (American English, male): the narrator is a casual guy
talking to his computer. Other American choices: af_heart, af_bella, am_fenrir, am_puck.
Licence: the Kokoro-82M model and voices are Apache-2.0 (hexgrad/Kokoro-82M);
kokoro-onnx is MIT. The espeak-ng phonemiser it installs is GPL-3.0; it is only used here
to make the audio and is not shipped with the game.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ROUNDS = ROOT / 'ui/src/campaign/rounds.json'
DRAFTS = ROOT / 'ui/src/campaign/drafts'
OUT = ROOT / 'audio/campaign'
LOUD = 'I=-16:TP=-1.5:LRA=11'
# token -> (singular, plural)
WORDS = {'vote': ('vote', 'votes'), 'pop': ('popularity', 'popularity'), 'atk': ('Attack', 'Attack'),
         'money': ('dollar', 'dollars'), 'corp': ('corporation', 'corporations')}


def spoken(text):
    """The words to say for a printed line. "3 {vote}" -> "3 votes", "-1 {pop}" -> "minus 1 popularity"."""
    def token(m):
        sign, num, name = m.group(1), m.group(2), m.group(3)
        one, many = WORDS[name]
        if num is None:                       # bare symbol: "most {vote}" -> "most votes"
            before = m.string[:m.start()].rstrip().lower()
            return (sign or '') + (one if re.search(r'\b(a|an|one|each|per)$', before) else many)
        say = {'+': 'plus ', '-': 'minus ', '−': 'minus '}.get(sign, sign or '')
        return f'{say}{num} {one if num == "1" else many}'
    t = re.sub(r'(?:(?<![\w])([+\-−]))?(?:(\d+)\s*)?\{(vote|pop|atk|money|corp)\}', token, text)
    # "VP" is victory points. "AI" needs nothing: the phonemiser already says its two letters
    t = re.sub(r'\b1 VP\b', '1 victory point', t)
    t = re.sub(r'\bVP\b', 'victory points', t)
    t = re.sub(r'\$(\d+)', lambda m: f'{m.group(1)} dollar{"" if m.group(1) == "1" else "s"}', t)
    # the sleep machine is one word, "see-pap", not four letters
    t = re.sub(r'\bCPAP\b', 'see-pap', t)
    # years are said in two halves: "1837" -> "18 37". "1,200" has a comma and is left alone
    t = re.sub(r'\b(1[5-9])([1-9]\d)\b', r'\1 \2', t)
    left = re.findall(r'\{\w*\}', t)
    if left:
        sys.exit(f'Unknown symbol {left[0]} in line: {text}')
    return t


def key(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()[:12]


def encode(wav, mp3):
    """Two-pass loudness normalisation, then mono mp3."""
    p = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', wav, '-af', f'loudnorm={LOUD}:print_format=json',
                        '-f', 'null', '-'], capture_output=True, text=True, check=True)
    s = json.loads(p.stderr[p.stderr.rindex('{'):p.stderr.rindex('}') + 1])
    af = (f'loudnorm={LOUD}:linear=true:measured_I={s["input_i"]}:measured_TP={s["input_tp"]}'
          f':measured_LRA={s["input_lra"]}:measured_thresh={s["input_thresh"]}:offset={s["target_offset"]}')
    part = str(mp3) + '.part'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', af, '-ar', '24000', '-ac', '1',
                    '-b:a', '64k', '-f', 'mp3', part], check=True)
    os.replace(part, mp3)


def texts_of(data):
    """Every line the game reads out, from a ladder of rounds (v1) or a branching campaign (v2)."""
    texts = list((data.get('story') or {}).get('opening') or [])
    if data.get('v') == 2:
        for n in data.get('nodes', {}).values():
            if n.get('type') == 'fight':
                texts += (n.get('lines') or {}).values()
            elif n.get('type') in ('scene', 'end'):
                texts += n.get('text') or []
            elif n.get('type') == 'puzzle':
                texts += n.get('intro') or []
        texts.append('To be continued.')
    else:
        for r in data['rounds']:
            texts += (r.get('lines') or {}).values()
    # a page is a line, or {"text", "image"} when it has a picture of its own
    texts = [t.get('text') if isinstance(t, dict) else t for t in texts]
    return [t for t in texts if isinstance(t, str) and t.strip()]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--voice', default='am_michael')
    ap.add_argument('--speed', type=float, default=1.05)
    ap.add_argument('--models', default='/tmp/kokoro')
    ap.add_argument('--force', action='store_true', help='record every line again')
    ap.add_argument('--dry-run', action='store_true', help='print what would be said, write nothing')
    ap.add_argument('--file', help='record only this campaign, and delete nothing')
    a = ap.parse_args()

    files = [Path(a.file)] if a.file else [ROUNDS, *sorted(DRAFTS.glob('*.json'))]
    lines = {}
    for f in files:
        data = json.loads(f.read_text(encoding='utf-8-sig'))
        # a draft file is {id, name, data}
        lines.update({key(t): t for t in texts_of(data.get('data', data))})
    if a.dry_run:
        for k, t in lines.items():
            print(k, spoken(t))
        return
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [k for k in lines if a.force or not (OUT / f'{k}.mp3').is_file()]
    if todo:
        import soundfile as sf
        from kokoro_onnx import Kokoro
        d = Path(a.models)
        model = next((p for p in (d / 'kokoro-v1.0.onnx', d / 'kokoro-v1.0.int8.onnx') if p.is_file()), None)
        if not model or not (d / 'voices-v1.0.bin').is_file():
            sys.exit(f'Model files not found in {d} (see the setup steps at the top of this script).')
        tts = Kokoro(str(model), str(d / 'voices-v1.0.bin'))
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, 'line.wav')
            for i, k in enumerate(todo, 1):
                samples, rate = tts.create(spoken(lines[k]), voice=a.voice, speed=a.speed, lang='en-us')
                sf.write(wav, samples, rate, subtype='FLOAT')
                encode(wav, OUT / f'{k}.mp3')
                print(f'{i}/{len(todo)} {k} {lines[k][:60]}', flush=True)
    orphans = [] if a.file else [p for p in OUT.glob('*.mp3') if re.fullmatch(r'[0-9a-f]{12}', p.stem) and p.stem not in lines]
    for p in orphans:
        p.unlink()
    have = sorted(p.stem for p in OUT.glob('*.mp3') if re.fullmatch(r'[0-9a-f]{12}', p.stem))
    (OUT / 'index.json').write_text(json.dumps({'v': 1, 'keys': have}, separators=(',', ':')) + '\n')
    print(f'{len(lines)} lines, {len(todo)} recorded, {len(orphans)} deleted, '
          f'{sum(p.stat().st_size for p in OUT.glob("*.mp3")) / 1e6:.2f} MB in {OUT}')


if __name__ == '__main__':
    main()
