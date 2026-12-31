"""Executed in the offline build container, outside the application bundle."""
import hashlib
import json
from pathlib import Path

root = Path("query").resolve()
files = {}
for entry in sorted(root.rglob("*")):
    name = entry.relative_to(root).as_posix()
    if entry.is_symlink():
        entry.resolve(strict=True).relative_to(root)
        files[name] = "link:" + str(entry.readlink())
    elif entry.is_file():
        with entry.open("rb") as stream:
            files[name] = hashlib.file_digest(stream, "sha256").hexdigest()
    elif not entry.is_dir():
        raise ValueError("Unexpected runtime entry")
Path("/tmp/query-files.json").write_text(json.dumps(files, separators=(",", ":")))
