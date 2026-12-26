from io import BytesIO

import pytest

from app.storage import FileTooLargeError, LocalFileStorage


def test_local_storage_round_trips_with_an_opaque_key(tmp_path):
    storage = LocalFileStorage(tmp_path)

    key, size = storage.store(BytesIO(b"private file"), "report.txt", 100)

    assert key.endswith(".txt")
    assert "/" not in key and "\\" not in key
    assert key != "report.txt"
    assert size == len(b"private file")
    with storage.open(key) as stored:
        assert stored.read() == b"private file"


@pytest.mark.parametrize("key", ["", ".", "..", "../secret", r"..\\secret", "C:\\secret"])
def test_local_storage_rejects_traversal_keys(tmp_path, key):
    storage = LocalFileStorage(tmp_path)

    with pytest.raises(ValueError, match="Invalid storage key"):
        storage.open(key)


def test_oversized_storage_write_removes_partial_file(tmp_path):
    storage = LocalFileStorage(tmp_path)

    with pytest.raises(FileTooLargeError):
        storage.store(BytesIO(b"too large"), "report.txt", 4)

    assert list(tmp_path.iterdir()) == []


def test_missing_storage_object_is_reported(tmp_path):
    storage = LocalFileStorage(tmp_path)

    with pytest.raises(FileNotFoundError):
        storage.open("missing.txt")
