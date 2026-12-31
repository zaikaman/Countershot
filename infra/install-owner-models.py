"""Copy only pinned model assets from the build mount into the account image."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys


def install(source, target):
    files = json.loads(Path("scripts/memory-assets.json").read_text(encoding="utf-8"))
    if len(files) != 11 or len({asset["file"] for asset in files}) != 11:
        raise ValueError("Incomplete model inventory")
    for asset in files:
        name = asset["file"]
        if not re.fullmatch(r"(whisper/)?[\w-]+\.\w+", name):
            raise ValueError("Unexpected model name")
        src, dst = source / name, target / name
        if src.is_symlink() or src.parent.is_symlink() or not src.is_file():
            raise ValueError("Missing model or unexpected link")
        dst.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        with src.open("rb") as original, dst.open("xb") as copy:
            shutil.copyfileobj(original, copy)
        with dst.open("rb") as copy:
            if hashlib.file_digest(copy, "sha256").hexdigest() != asset["sha256"]:
                raise ValueError("Model hash mismatch")
        dst.chmod(0o444)


if __name__ == "__main__":
    install(Path(sys.argv[1]), Path(sys.argv[2]))
