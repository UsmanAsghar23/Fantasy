"""Fernet helpers for credentials stored on fantasy connections (ESPN cookies)."""

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, status

from app.core.config import settings


class EncryptionNotConfigured(Exception):
    pass


def require_encryption_key() -> bytes:
    key = (settings.connection_encryption_key or "").strip()
    if not key:
        raise EncryptionNotConfigured(
            "CONNECTION_ENCRYPTION_KEY is not set; ESPN connections are disabled"
        )
    return key.encode("utf-8")


def encrypt_secret(plaintext: str | None) -> str | None:
    if plaintext is None or plaintext == "":
        return None
    try:
        return Fernet(require_encryption_key()).encrypt(plaintext.encode("utf-8")).decode("utf-8")
    except EncryptionNotConfigured:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Invalid CONNECTION_ENCRYPTION_KEY",
        ) from exc


def decrypt_secret(ciphertext: str | None) -> str | None:
    if ciphertext is None or ciphertext == "":
        return None
    try:
        return Fernet(require_encryption_key()).decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except EncryptionNotConfigured:
        raise
    except InvalidToken as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored credentials could not be decrypted; check CONNECTION_ENCRYPTION_KEY",
        ) from exc
