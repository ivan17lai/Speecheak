"""Download the pinned Speecheak model, verifying both size and SHA-256."""
# SPDX-License-Identifier: AGPL-3.0-or-later
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

MODEL = Path(__file__).resolve().parents[1] / "web/data/model_int8.onnx"
SOURCE = (
    "https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/resolve/"
    "2e12ec2f203c8bf6019647add921482fa593da21/onnx/model_int8.onnx"
)
SIZE = 122_963_394
DIGEST = "52103da71501481a503681ac90c6d6fcf01e08bfeeb14d155998cbf7dc6ea811"


def verify(path):
    if path.stat().st_size != SIZE:
        return False
    digest = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest() == DIGEST


def main():
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    # Keep each installation's optional lesson file local and never overwrite it.
    lessons = MODEL.with_name("lessons.json")
    if not lessons.exists():
        lessons.write_text('{"units": {}}\n', encoding="utf-8")
    if MODEL.exists():
        if not verify(MODEL):
            raise SystemExit("Model checksum mismatch. Move the existing file aside and retry.")
        print("Model verified:", MODEL)
        return
    print("Downloading OpenPronounce model (123 MB)...", flush=True)
    with NamedTemporaryFile(dir=MODEL.parent, suffix=".part", delete=False) as tmp:
        path = Path(tmp.name)
    try:
        with urlopen(SOURCE, timeout=120) as response, path.open("wb") as stream:
            while block := response.read(1024 * 1024):
                if stream.tell() + len(block) > SIZE:
                    raise SystemExit("Unexpected download size.")
                stream.write(block)
        if not verify(path):
            raise SystemExit("Download checksum mismatch. Please retry.")
        path.replace(MODEL)
        print("Model verified:", MODEL)
    finally:
        path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()

