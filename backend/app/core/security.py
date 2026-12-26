from argon2 import PasswordHasher
from argon2.exceptions import VerificationError


_password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash.startswith("$argon2id$"):
        return False

    try:
        return _password_hasher.verify(stored_hash, password)
    except VerificationError:
        return False
