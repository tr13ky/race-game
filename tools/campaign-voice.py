#!/usr/bin/env python3
"""Record the campaign's voice lines with Kokoro TTS, offline.

Setup (once; needs ffmpeg on PATH; nothing is added to the repo):
  python3 -m venv /tmp/kokoro-venv
  /tmp/kokoro-venv/bin/pip install kokoro-onnx soundfile
  mkdir -p /tmp/kokoro && cd /tmp/kokoro
  B=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
  curl -LO $B/kokoro-v1.0.onnx -LO $B/voices-v1.0.bin      (or kokoro-v1.0.int8.onnx, 92 MB)
Run (from anywhere):
  /tmp/kokoro-venv/bin/python tools/campaign-voice.py [--style newsreel|plain] [--voice NAME] [--speed N]
      [--models /tmp/kokoro] [--force] [--dry-run]

Reads ui/src/campaign/rounds.json and every draft in ui/src/campaign/drafts/, either kind of campaign (--file: just that
one, and nothing is deleted): every non-empty story.opening page and every
fight's lines (rounds[].lines, or nodes[].lines), and in a branching campaign the pages of every scene and ending
and the pages before every puzzle (choices are not read out). It writes
audio/campaign/<key>.mp3 (mono 64 kbps, -16 LUFS) plus index.json, where key is the first
12 hex of sha256 of the exact line text. Existing files are kept and files for lines that
no longer exist are deleted.
index.json also names the voice the files were recorded in; the game puts that name on each file's
address, so a browser does not play an old clip from its cache. A change of --style, --voice,
--speed or of a STYLES entry records every line again by itself. After changing how spoken() reads a
word, or the code in process(), add --force (and raise 'take' in the style, to get past caches).
Styles:
  newsreel (default)  an old newsreel announcer, clean: am_fenrir at speed 1.2, two semitones up,
                      band about 250-5000 Hz, a little warmth from soft clipping, quiet pauses,
                      no crackle, hiss or hum
  plain               the earlier voice, a casual guy talking to his computer: am_michael at
                      speed 1.05, untreated
Other American voices: af_heart, af_bella, am_puck.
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
RATE = 24000
# pitch: semitones (formants move with it). drive: soft clipping. af: ffmpeg filters on the speech.
# limit: peak limiter. gate: pauses below this level (dBFS, speech being about -20) are turned down.
STYLES = {
    'newsreel': dict(voice='am_fenrir', speed=1.2, pitch=2.0, drive=0.6, limit=0.55, gate=-42, take=1,
                     af='highpass=f=250,highpass=f=250,lowpass=f=5000,lowpass=f=5000,equalizer=f=1600:t=q:w=1:g=4'),
    'plain': dict(voice='am_michael', speed=1.05, take=1),
}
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


def ffilter(x, af):
    import numpy as np
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                        '-af', af, '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-'],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).astype(np.float64)


def level(x):
    """The speech at -20 dBFS (silence not counted), so the settings above mean the same for every line."""
    import numpy as np
    loud = x[np.abs(x) > .01 * np.abs(x).max()]
    return x * (.1 / np.sqrt(np.mean(loud ** 2))) if len(loud) else x


def gate(x, db):
    """Turn the pauses down by 30 dB. It opens 60 ms before a sound and closes 100 ms after, with soft edges."""
    import numpy as np
    hop = RATE // 100
    frames = np.pad(x, (0, -len(x) % hop)).reshape(-1, hop)
    loud = np.sqrt(np.mean(frames ** 2, axis=1)) > 10 ** (db / 20)
    opened = np.array([loud[max(i - 10, 0):i + 7].any() for i in range(len(loud))])
    gain = np.repeat(np.where(opened, 1.0, 10 ** (-30 / 20)), hop)
    ramp = np.hanning(RATE // 50)
    gain = np.convolve(np.pad(gain, len(ramp), mode='edge'), ramp / ramp.sum(), 'same')[len(ramp):-len(ramp)]
    return x * gain[:len(x)]


def process(samples, style):
    """What a style does to the recorded speech. A style without 'af' is left as it came."""
    import numpy as np
    if 'af' not in style:
        return samples
    on = np.flatnonzero(np.abs(samples) > .015 * np.abs(samples).max())     # trim, so pauses match
    x = level(np.asarray(samples[max(on[0] - 600, 0):on[-1] + 2400], dtype=np.float64))
    p = 2 ** (style['pitch'] / 12)
    x = ffilter(x, f'asetrate={round(RATE * p)},aresample={RATE},atempo={1 / p:.5f}')
    k = style['drive'] / .3
    x = level(ffilter(np.tanh(k * x) / k, style['af']))
    # shave the rare tall peak so loudnorm can stay linear and still reach -16 LUFS
    x = ffilter(x, f'alimiter=limit={style["limit"]}:attack=3:release=60:level=disabled')
    return np.pad(gate(x, style['gate']), (RATE // 20, RATE * 12 // 100))


def voice_tag(name, style):
    return f'{name}-{hashlib.sha256(json.dumps(style, sort_keys=True).encode()).hexdigest()[:8]}'


def measure(path, af):
    """loudnorm's reading of a file after the filters in af."""
    p = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', f'{af}loudnorm={LOUD}:print_format=json',
                        '-f', 'null', '-'], capture_output=True, text=True, check=True)
    return json.loads(p.stderr[p.stderr.rindex('{'):p.stderr.rindex('}') + 1])


def encode(wav, mp3):
    """Two-pass loudness normalisation, then mono mp3. A very short line can come out too quiet or too peaky
    that way: it gets a plain gain and a limiter instead, until it reads -17.5..-14.5 LUFS with peaks under -1 dBTP."""
    s = measure(wav, '')
    af = (f'loudnorm={LOUD}:linear=true:measured_I={s["input_i"]}:measured_TP={s["input_tp"]}'
          f':measured_LRA={s["input_lra"]}:measured_thresh={s["input_thresh"]}:offset={s["target_offset"]}')
    part = str(mp3) + '.part'

    def write(af):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', af, '-ar', str(RATE), '-ac', '1',
                        '-b:a', '64k', '-f', 'mp3', part], check=True)
        out = measure(part, '')
        return float(out['input_i']), float(out['input_tp'])

    loud, peak = write(af)
    gain, limit = -16 - float(s['input_i']), -2.5
    for _ in range(6):
        if -17.5 <= loud <= -14.5 and peak <= -1.1:
            break
        loud, peak = write(f'volume={gain:.2f}dB,alimiter=limit={10 ** (limit / 20):.4f}:attack=3:release=60:level=disabled')
        gain += -16 - loud
        limit -= max(peak + 1.3, 0)
    else:
        print(f'warning: {Path(mp3).name} reads {loud} LUFS, peak {peak} dBTP', flush=True)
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
    ap.add_argument('--style', choices=STYLES, default='newsreel')
    ap.add_argument('--voice', help="another Kokoro voice than the style's")
    ap.add_argument('--speed', type=float, help="another speed than the style's")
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
    style = dict(STYLES[a.style], **{k: v for k, v in (('voice', a.voice), ('speed', a.speed)) if v is not None})
    tag = voice_tag(a.style, style)
    OUT.mkdir(parents=True, exist_ok=True)
    index = OUT / 'index.json'
    again = a.force or (index.is_file() and json.loads(index.read_text()).get('voice') != tag)
    if again and a.file and index.is_file() and json.loads(index.read_text()).get('voice') != tag:
        sys.exit('The recordings are in another voice. Run without --file first, so they are not mixed.')
    todo = [k for k in lines if again or not (OUT / f'{k}.mp3').is_file()]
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
                samples, rate = tts.create(spoken(lines[k]), voice=style['voice'], speed=style['speed'], lang='en-us')
                assert rate == RATE
                sf.write(wav, process(samples, style), rate, subtype='FLOAT')
                encode(wav, OUT / f'{k}.mp3')
                print(f'{i}/{len(todo)} {k} {lines[k][:60]}', flush=True)
    orphans = [] if a.file else [p for p in OUT.glob('*.mp3') if re.fullmatch(r'[0-9a-f]{12}', p.stem) and p.stem not in lines]
    for p in orphans:
        p.unlink()
    have = sorted(p.stem for p in OUT.glob('*.mp3') if re.fullmatch(r'[0-9a-f]{12}', p.stem))
    index.write_text(json.dumps({'v': 1, 'voice': tag, 'keys': have}, separators=(',', ':')) + '\n')
    print(f'{len(lines)} lines, {len(todo)} recorded, {len(orphans)} deleted, '
          f'{sum(p.stat().st_size for p in OUT.glob("*.mp3")) / 1e6:.2f} MB in {OUT}')


if __name__ == '__main__':
    main()
