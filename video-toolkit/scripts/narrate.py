import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import types
from pathlib import Path

# arbotts/__init__.py eagerly imports arbotts.clone (optional torch extra).
# Stub arbotts.clone when torch is absent so ONNX-only ArboTTS works cleanly.
try:
    import torch  # noqa: F401
except ImportError:
    _stub = types.ModuleType("arbotts.clone")
    _stub.AutoClone = None
    _stub.StudioClone = None
    _stub.rewrite_indonesian_phonetics = lambda x: x
    sys.modules.setdefault("arbotts.clone", _stub)

from arbotts import ArboTTS

PRONUNCIATION_MAP = [
    (re.compile(r"\bKKN\s+Space\b", re.IGNORECASE), "KKN Speis"),
    (re.compile(r"\bSpace\b", re.IGNORECASE), "Speis"),
    (re.compile(r"\bWorkspace\b", re.IGNORECASE), "Workspeis"),
    (re.compile(r"\bchat\b", re.IGNORECASE), "cet"),
    (re.compile(r"\bscan\b", re.IGNORECASE), "sken"),
    (re.compile(r"\bQR\b"), "kiu ar"),
]

BREAK_TOKEN_RE = re.compile(r'<break\s+time=["\'](\d+)(ms|s)["\']\s*/?>|\.\.\.|\n', re.IGNORECASE)


def to_spoken_indonesian(text: str) -> str:
    out = text
    for pattern, repl in PRONUNCIATION_MAP:
        out = pattern.sub(repl, out)
    return out


def clean_display_text(text: str) -> str:
    no_tags = re.sub(r'<break\s+time=["\']\d+(?:ms|s)["\']\s*/?>', " ", text, flags=re.IGNORECASE)
    no_newlines = re.sub(r"\s*\n+\s*", " ", no_tags)
    return re.sub(r"\s{2,}", " ", no_newlines).strip()


def validate_sentence_lengths(seg_id: str, display_text: str) -> None:
    sentences = [s.strip() for s in re.split(r"[.!?]+", display_text) if s.strip()]
    for s in sentences:
        words = s.split()
        if len(words) > 15:
            print(f"[Warn] Segment '{seg_id}' has {len(words)} words (>15): {s}")


def parse_prosody_chunks(text: str) -> list[tuple[str, int]]:
    """Split text into (spoken_chunk, trailing_pause_ms) respecting <break>, ellipsis (...), and newlines."""
    chunks: list[tuple[str, int]] = []
    pos = 0
    for match in BREAK_TOKEN_RE.finditer(text):
        before = text[pos:match.start()].strip()
        token = match.group(0)
        if match.group(1):
            val = int(match.group(1))
            unit = (match.group(2) or "ms").lower()
            pause_ms = val * 1000 if unit == "s" else val
        elif token == "...":
            pause_ms = 420
        else:
            pause_ms = 260

        if before:
            chunks.append((before, pause_ms))
        elif chunks:
            prev_text, prev_pause = chunks[-1]
            chunks[-1] = (prev_text, prev_pause + pause_ms)
        pos = match.end()

    tail = text[pos:].strip()
    if tail:
        chunks.append((tail, 0))
    return chunks


def probe_duration_ms(wav_path: Path) -> int:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(wav_path),
        ],
        text=True,
    ).strip()
    return int(round(float(out) * 1000))


def main():
    parser = argparse.ArgumentParser(description="Generate natural Indonesian narration using ArboTTS")
    parser.add_argument("--script", required=True, help="Path to JSON script file")
    parser.add_argument("--out", default="public/audio/voiceover.wav", help="Output WAV path")
    parser.add_argument("--voice", default="nina", choices=["nina", "omar", "nina-v3", "omar-v3"], help="ArboTTS voice tier")
    parser.add_argument("--speaker", default="arba", choices=["arbo", "bimo", "dimas", "danu", "arba", "sita", "maya"], help="ArboTTS speaker profile")
    parser.add_argument("--speed", type=float, default=0.95, help="Speech speed multiplier (recommended 0.92-0.98)")
    parser.add_argument("--manifest", default="", help="Optional output JSON path for per-segment timestamps")
    args = parser.parse_args()

    script_path = Path(args.script)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    payload = json.loads(script_path.read_text(encoding="utf-8"))
    if isinstance(payload, dict):
        style_instruction = payload.get("styleInstruction", "")
        default_speed = float(payload.get("speed", args.speed))
        segments = payload.get("segments", [])
    else:
        style_instruction = ""
        default_speed = args.speed
        segments = payload

    if not isinstance(segments, list) or len(segments) == 0:
        raise ValueError("Script JSON must contain a non-empty list of segments")

    speed = args.speed if "--speed" in sys.argv else default_speed
    print(f"[ArboTTS] Loading tier='{args.voice}' speaker='{args.speaker}' speed={speed}...")
    if style_instruction:
        print(f"[ArboTTS] Style direction: {style_instruction}")
    tts = ArboTTS(tier=args.voice)

    concat_inputs = []
    manifest_entries = []
    cursor_ms = 0

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        for idx, seg in enumerate(segments):
            seg_id = str(seg.get("id", f"seg_{idx}"))
            raw_text = str(seg.get("text", "")).strip()
            spoken_source = str(seg.get("spokenText", "")).strip() or raw_text
            pause_ms = int(seg.get("pauseMs", 420))
            seg_speed = float(seg.get("speed", speed))
            if not raw_text:
                continue

            display_text = clean_display_text(raw_text)
            validate_sentence_lengths(seg_id, display_text)

            chunks = parse_prosody_chunks(spoken_source)
            seg_chunk_files = []
            for c_idx, (chunk_text, inner_pause_ms) in enumerate(chunks):
                spoken_chunk = to_spoken_indonesian(chunk_text)
                raw_wav = tmp / f"seg_{idx}_c{c_idx}_raw.wav"
                norm_chunk = tmp / f"seg_{idx}_c{c_idx}.wav"

                tts.speak(
                    spoken_chunk,
                    output_file=str(raw_wav),
                    lang="id",
                    speaker=args.speaker,
                    speed=seg_speed,
                )
                pad_sec = max(0.0, inner_pause_ms / 1000.0)
                af = f"loudnorm=I=-16:TP=-1.5:LRA=11"
                if pad_sec > 0:
                    af = f"{af},apad=pad_dur={pad_sec:.3f}"
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                        "-i", str(raw_wav),
                        "-af", af,
                        "-ar", "24000", "-ac", "1",
                        str(norm_chunk),
                    ],
                    check=True,
                )
                seg_chunk_files.append(norm_chunk)

            seg_spoken_wav = tmp / f"seg_{idx}_spoken.wav"
            seg_list = tmp / f"seg_{idx}_list.txt"
            seg_list.write_text(
                "\n".join(f"file '{p.as_posix()}'" for p in seg_chunk_files) + "\n",
                encoding="utf-8",
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-f", "concat", "-safe", "0", "-i", str(seg_list),
                    "-c", "copy", str(seg_spoken_wav),
                ],
                check=True,
            )
            spoken_ms = probe_duration_ms(seg_spoken_wav)

            # Append inter-segment silence (300-600ms)
            seg_final_wav = tmp / f"seg_{idx}_final.wav"
            pad_sec = max(0.0, pause_ms / 1000.0)
            subprocess.run(
                [
                    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-i", str(seg_spoken_wav),
                    "-af", f"apad=pad_dur={pad_sec:.3f}",
                    "-ar", "24000", "-ac", "1",
                    str(seg_final_wav),
                ],
                check=True,
            )
            seg_dur_ms = probe_duration_ms(seg_final_wav)
            print(f"  - {seg_id}: spoken={spoken_ms/1000:.2f}s, total={seg_dur_ms/1000:.2f}s (pause={pause_ms}ms)")

            manifest_entries.append({
                "id": seg_id,
                "text": display_text,
                "startMs": cursor_ms,
                "spokenEndMs": cursor_ms + spoken_ms,
                "endMs": cursor_ms + seg_dur_ms,
                "durationMs": seg_dur_ms,
                "pauseMs": pause_ms,
            })
            cursor_ms += seg_dur_ms
            concat_inputs.append(seg_final_wav)

        concat_txt = tmp / "concat.txt"
        concat_txt.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in concat_inputs) + "\n",
            encoding="utf-8",
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-f", "concat", "-safe", "0", "-i", str(concat_txt),
                "-c", "copy", str(out_path),
            ],
            check=True,
        )

    if args.manifest:
        mpath = Path(args.manifest)
        mpath.parent.mkdir(parents=True, exist_ok=True)
        mpath.write_text(
            json.dumps(
                {
                    "styleInstruction": style_instruction,
                    "speed": speed,
                    "totalDurationMs": cursor_ms,
                    "segments": manifest_entries,
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        print(f"[ArboTTS] Wrote timing manifest ({cursor_ms} ms) -> {mpath}")

    print(f"[ArboTTS] Wrote narration WAV -> {out_path}")


if __name__ == "__main__":
    main()
