"""Birds' calls for the drive: python3 art-src/sounds/birds.py (macOS: curl, afconvert; needs numpy).
Takes the CC0 recordings in README.md, cuts out the calls, filters off what lies outside them, turns the hiss down, evens
their loudness, and writes public/sounds/*.m4a (AAC, mono, 32 kHz)."""
import os, struct, subprocess, tempfile
import numpy as np

RATE = 32000
# name: iNaturalist sound, from and to (s), lowest and highest frequency kept (Hz)
CLIPS = {
    'koel': ('594236.m4a', 1.95, 7.5, 700, 9000),
    'peacock': ('1979792.mp3', 1.0, 5.7, 400, 9000),
    'gull': ('1126155.m4a', 1.2, 9.7, 500, 9000),
    'gulls': ('1126155.m4a', 10.0, 17.0, 500, 9000),
    'owl': ('433337.wav', 0.5, 11.2, 450, 1700),
    'owl2': ('486286.wav', 2.9, 10.0, 450, 2600),
    'blackbird': ('127044.m4a', 0.4, 4.9, 1200, 11000),
    'blackbird2': ('127044.m4a', 7.2, 13.7, 1200, 11000),
    'thrush': ('913257.m4a', 4.3, 8.6, 1500, 9000),
    'chorus': ('1326160.m4a', 0.0, 24.0, 1500, 9500),
    'robin': ('2010672.m4a', 7.4, 13.2, 1500, 11000),
    'magpierobin': ('1409318.mp3', 0.9, 3.9, 1700, 11000),
    'magpierobin2': ('828422.wav', 0.0, 4.4, 2500, 10000),
    'parakeet': ('1681177.wav', 0.15, 1.9, 1200, 11000),
    'parakeets': ('2017493.wav', 0.1, 2.3, 1200, 11000),
}

def wav(path):
    b, at = open(path, 'rb').read(), 12
    while at < len(b):
        kind, n = b[at:at + 4], struct.unpack('<I', b[at + 4:at + 8])[0]
        if kind == b'data':
            return np.frombuffer(b[at + 8:at + 8 + n - n % 2], '<i2').astype(np.float64) / 32768
        at += 8 + n + n % 2

def clean(d, low, high):
    """Short-time spectra: out of band off, and each band down by up to 15 dB where it is no louder than its own hiss."""
    n, hop = 1024, 256
    win = np.sqrt(np.hanning(n + 1)[:-1])
    d = np.pad(d, n)
    frames = np.array([np.fft.rfft(d[i:i + n] * win) for i in range(0, len(d) - n, hop)])
    f = np.fft.rfftfreq(n, 1 / RATE)
    band = 1 / (1 + (low / np.maximum(f, 1)) ** 8) / (1 + (f / high) ** 8)
    level = np.abs(frames)
    hiss = np.percentile(level[level.sum(1) > 1e-6], 30, axis=0)
    gain = np.clip((level - 1.6 * hiss) / (level + 1e-9), 0.18, 1)
    for axis, width in ((0, 5), (1, 3)):  # smoothed, or it warbles
        gain = np.apply_along_axis(lambda v: np.convolve(np.pad(v, width // 2, mode='edge'), np.ones(width) / width, 'valid'), axis, gain)
    out = np.zeros(len(d))
    for i, s in enumerate(frames * gain * band):
        out[i * hop:i * hop + n] += np.fft.irfft(s) * win
    return out[n:-n] / 2

if __name__ == '__main__':
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/sounds')
    with tempfile.TemporaryDirectory() as tmp:
        for source in {c[0] for c in CLIPS.values()}:
            subprocess.run(['curl', '-sf', '-A', 'curl', '-o', f'{tmp}/{source}', f'https://static.inaturalist.org/sounds/{source}'], check=True)
            subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{RATE}', '-c', '1', f'{tmp}/{source}', f'{tmp}/{source}.wav'], check=True)
        for name, (source, a, b, low, high) in CLIPS.items():
            d = clean(wav(f'{tmp}/{source}.wav')[int(a * RATE):int(b * RATE)], low, high)
            ramp = np.minimum(1, np.minimum(np.arange(len(d)), np.arange(len(d))[::-1]) / (0.06 * RATE))
            loud = np.sqrt(np.percentile(np.convolve(d * d, np.ones(1600) / 1600, 'same'), 95))  # its loud parts, over 50 ms
            d = d * ramp * min(0.16 / loud, 0.95 / np.abs(d).max())
            pcm = (d * 32767).astype('<i2').tobytes()
            with open(f'{tmp}/{name}.wav', 'wb') as f:
                f.write(b'RIFF' + struct.pack('<I', 36 + len(pcm)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, RATE, RATE * 2, 2, 16) + b'data' + struct.pack('<I', len(pcm)) + pcm)
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '48000', f'{tmp}/{name}.wav', f'{root}/{name}.m4a'], check=True)
            print(f'{name}: {len(d) / RATE:.1f} s, peak {np.abs(d).max():.2f}, {os.path.getsize(f"{root}/{name}.m4a") // 1024} KB')
