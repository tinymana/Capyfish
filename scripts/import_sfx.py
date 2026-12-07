#!/usr/bin/env python3
"""Import ElevenLabs sound effects into public/audio/sfx/.

Usage: python3 scripts/import_sfx.py <file-or-folder> [...]

Each file is matched to a game sound by the start of its ElevenLabs name (the prompt), trimmed of
silence, peak-normalised, converted to small mono MP3s (<key>_<n>.mp3) and listed in
public/audio/sfx/manifest.json. Several takes of one sound become variants the game picks between.
"""
import json, os, re, subprocess, sys, glob

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio', 'sfx')
# prompt start (lower case, underscores) -> sound key
MATCH = [
    ('fishing_rod_cast', 'cast'), ('small_red_bobber', 'plop'), ('bobber_dipping', 'bite'),
    ('fishing_reel_crank', 'reel'), ('fishing_line_creak', 'tension'), ('fishing_line_snap', 'snap'),
    ('snapping_a_fishing', 'snap'), ('small_fish_splash', 'splash_small'), ('big_heavy', 'splash_big'),
    ('fish_leaping', 'fish_jump'), ('fish_flopping', 'land'), ('handful_of_gold', 'coins'),
    ('cheerful_shop', 'buy'), ('gentle_hand_paddl', 'paddle'), ('landing_net', 'net'),
    ('huge_deep_under', 'pickle_wake'), ('giant_cartoon_fish', 'pickle_roar'), ('cute_capybara', 'capy_squeak'),
    ('small_group_of', 'cheer'), ('soft_wooden_bubble', 'ui_tap'), ('bubbly_whoosh', 'ui_open'),
    ('gentle_friendly_boop', 'error'), ('sparkly_magical', 'record'), ('tropical_pond_amb', 'amb_pond'),
]
LOOPS = {'reel', 'amb_pond'}

def key_for(path):
    name = re.sub(r'^[0-9a-f]{8}-', '', os.path.basename(path)).lower()
    for prefix, key in MATCH:
        if name.startswith(prefix):
            return key
    return None

def peak(path):
    out = subprocess.run(['ffmpeg', '-v', 'info', '-i', path, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = re.search(r'max_volume: (-?[0-9.]+) dB', out)
    return float(m.group(1)) if m else 0.0

def main(args):
    files = []
    for a in args:
        files += sorted(glob.glob(os.path.join(a, '*.mp3'))) if os.path.isdir(a) else [a]
    os.makedirs(OUT, exist_ok=True)
    man_path = os.path.join(OUT, 'manifest.json')
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    seen = {}
    for f in files:
        key = key_for(f)
        if not key:
            print('skip (unknown sound):', os.path.basename(f)); continue
        take = re.search(r'_(\d+)-\d+\.mp3$', f)
        src_id = re.sub(r'^[0-9a-f]{8}-', '', os.path.basename(f))
        entry = manifest.setdefault(key, {'files': [], 'sources': [], 'loop': key in LOOPS})
        if src_id in entry['sources']:
            continue
        n = len(entry['files']) + 1
        name = f'{key}_{n}.mp3'
        tmp = os.path.join(OUT, '_tmp.wav')
        trim = ('silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02,'
                'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.04,areverse')
        fade = 'afade=t=in:d=0.008,areverse,afade=t=in:d=0.03,areverse'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-af', f'{trim},{fade}', '-ac', '1', '-ar', '44100', tmp], check=True)
        gain = -3.0 - peak(tmp)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', f'volume={gain}dB', '-b:a', '96k', os.path.join(OUT, name)], check=True)
        os.remove(tmp)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', os.path.join(OUT, name)], capture_output=True, text=True).stdout or 0)
        entry['files'].append(name); entry['sources'].append(src_id)
        seen[key] = seen.get(key, 0) + 1
        print(f'{key:12s} <- {src_id}  ({dur:.2f}s, {gain:+.1f} dB)')
    json.dump(manifest, open(man_path, 'w'), indent=1, sort_keys=True)
    print('manifest:', {k: len(v['files']) for k, v in manifest.items()})

if __name__ == '__main__':
    main(sys.argv[1:] or ['.'])
