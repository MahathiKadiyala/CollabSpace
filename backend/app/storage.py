import os
from pathlib import Path
from typing import BinaryIO, Protocol
from uuid import uuid4


class FileTooLargeError(Exception):
    pass


class FileStorage(Protocol):
    def store(self, source: BinaryIO, original_name: str, max_bytes: int) -> tuple[str, int]: ...

    def open(self, key: str) -> BinaryIO: ...

    def delete(self, key: str) -> None: ...

    def stage_delete(self, key: str) -> str | None: ...

    def restore(self, staged_key: str, original_key: str) -> None: ...

    def finalize_delete(self, staged_key: str) -> None: ...


class LocalFileStorage:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        if not key or Path(key).name != key or "/" in key or "\\" in key:
            raise ValueError("Invalid storage key")
        path = (self.root / key).resolve()
        if path.parent != self.root:
            raise ValueError("Invalid storage key")
        return path

    def store(self, source: BinaryIO, original_name: str, max_bytes: int) -> tuple[str, int]:
        suffix = Path(original_name).suffix.lower()
        key = f"{uuid4().hex}{suffix}"
        destination = self._path(key)
        size = 0
        try:
            with destination.open("wb") as output:
                while True:
                    chunk = source.read(64 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_bytes:
                        raise FileTooLargeError
                    output.write(chunk)
        except FileTooLargeError:
            destination.unlink(missing_ok=True)
            raise
        except OSError:
            destination.unlink(missing_ok=True)
            raise
        return key, size

    def open(self, key: str) -> BinaryIO:
        return self._path(key).open("rb")

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def stage_delete(self, key: str) -> str | None:
        source = self._path(key)
        if not source.exists():
            return None
        staged_key = f".delete-{uuid4().hex}"
        os.replace(source, self._path(staged_key))
        return staged_key

    def restore(self, staged_key: str, original_key: str) -> None:
        os.replace(self._path(staged_key), self._path(original_key))

    def finalize_delete(self, staged_key: str) -> None:
        self.delete(staged_key)


DEFAULT_UPLOAD_DIR = Path(
    os.getenv("COLLABSPACE_UPLOAD_DIR", str(Path(__file__).resolve().parents[1] / "uploads"))
)
file_storage: FileStorage = LocalFileStorage(DEFAULT_UPLOAD_DIR)
