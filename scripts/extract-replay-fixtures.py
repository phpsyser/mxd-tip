"""Extract unmodified frames from the user's existing offline recordings."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2

parser = argparse.ArgumentParser()
parser.add_argument('recordings', type=Path)
parser.add_argument('--scene', choices=['pickups', 'chat', 'pickups-10fps'])
args = parser.parse_args()
output = Path(__file__).resolve().parents[1] / 'tests/fixtures/sequences'
output.mkdir(parents=True, exist_ok=True)
scenes = [
    ('pickups', '2026-12-16_23-56-40.avi', 75, 100, 4),
    ('chat', '2026-12-18_23-03-19.avi', 40, 76, 4),
    ('pickups-10fps', '2026-12-16_23-56-40.avi', 75, 100, 10),
]
manifest_path = output / 'manifest.json'
manifest = json.loads(manifest_path.read_text(encoding='utf8')) if args.scene and manifest_path.exists() else []
for name, filename, start, end, fps in scenes:
    if args.scene and name != args.scene:
        continue
    capture = cv2.VideoCapture(str(args.recordings / filename))
    if not capture.isOpened():
        raise RuntimeError(f'Cannot open {filename}')
    frames = []
    for index, ms in enumerate(range(start * 1000, end * 1000, 1000 // fps)):
        capture.set(cv2.CAP_PROP_POS_MSEC, ms)
        ok, pixels = capture.read()
        if not ok:
            raise RuntimeError(f'Cannot read {filename} at {ms} ms')
        path = output / f'{name}-{index:03}.png'
        if not cv2.imwrite(str(path), pixels, [cv2.IMWRITE_PNG_COMPRESSION, 6]):
            raise RuntimeError(f'Cannot write {path}')
        frames.append({'file': path.name, 'offsetMs': ms - start * 1000, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
    capture.release()
    manifest = [entry for entry in manifest if entry['name'] != name]
    manifest.append({'name': name, 'fps': fps, 'source': filename, 'sourceStartMs': start * 1000, 'frames': frames})
    print(f'{name}: {len(frames)} frames')
manifest_path.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf8')
