import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import resample_poly


def main():
    parser = argparse.ArgumentParser(description="Transcribe audio into Remotion Caption[] JSON using Whisper")
    parser.add_argument("--audio", default="public/audio/voiceover.wav", help="Input audio file")
    parser.add_argument("--out", default="public/captions.json", help="Output Remotion Caption[] JSON path")
    parser.add_argument("--model", default="base", help="Whisper model size (tiny, base, small, medium)")
    parser.add_argument("--language", default="id", help="Language code (default: id)")
    parser.add_argument("--prompt", default="", help="Optional initial_prompt for domain vocabulary")
    args = parser.parse_args()

    audio_path = Path(args.audio)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    print(f"[Whisper] Loading faster-whisper '{args.model}' (compute_type=int8)...")
    model = WhisperModel(args.model, device="cpu", compute_type="int8")

    audio_data, sr = sf.read(str(audio_path), dtype="float32")
    if audio_data.ndim > 1:
        audio_data = audio_data.mean(axis=1)
    if sr != 16000:
        from math import gcd
        g = gcd(sr, 16000)
        audio_data = resample_poly(audio_data, 16000 // g, sr // g).astype(np.float32)

    segments, _info = model.transcribe(
        audio_data,
        language=args.language,
        initial_prompt=args.prompt or None,
        word_timestamps=True,
        vad_filter=True,
    )

    captions = []
    for seg in segments:
        words = getattr(seg, "words", None) or []
        for w in words:
            start_ms = int(round(w.start * 1000))
            end_ms = int(round(w.end * 1000))
            captions.append({
                "text": w.word,
                "startMs": start_ms,
                "endMs": max(start_ms + 80, end_ms),
                "timestampMs": int(round((start_ms + end_ms) / 2)),
                "confidence": round(float(w.probability), 4) if w.probability is not None else None,
            })

    out_path.write_text(json.dumps(captions, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[Whisper] Wrote {len(captions)} word-level captions -> {out_path}")


if __name__ == "__main__":
    main()
