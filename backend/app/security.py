import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from Crypto.Cipher import AES
from backend.app.config import settings


def _get_master_secret_string() -> str:
    """
    Returns the active encryption master key:
    1. DATAFLOW_SECRET_KEY environment variable if explicitly configured.
    2. Persistent per-machine 256-bit key stored in data/metadata/.master.key.
    """
    if settings.SECRET_KEY and settings.SECRET_KEY.strip():
        return settings.SECRET_KEY.strip()

    key_path = settings.MASTER_KEY_PATH
    key_path.parent.mkdir(parents=True, exist_ok=True)
    if key_path.exists():
        stored = key_path.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            return stored

    generated = secrets.token_hex(32)
    key_path.write_text(generated, encoding="utf-8")
    return generated


def _get_derived_key() -> bytes:
    return hashlib.sha256(_get_master_secret_string().encode("utf-8")).digest()


def _get_legacy_derived_key() -> bytes:
    return hashlib.sha256(settings.LEGACY_SECRET_KEY.encode("utf-8")).digest()


def _decrypt_with_key(encrypted_text: str, key: bytes) -> str:
    data = base64.b64decode(encrypted_text.encode("utf-8"))
    if len(data) < 32:
        raise ValueError("Payload too short for AES-GCM")
    nonce = data[:16]
    tag = data[16:32]
    ciphertext = data[32:]
    cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
    plaintext = cipher.decrypt_and_verify(ciphertext, tag)
    return plaintext.decode("utf-8")


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    key = _get_derived_key()
    cipher = AES.new(key, AES.MODE_GCM)
    ciphertext, tag = cipher.encrypt_and_digest(plaintext.encode("utf-8"))
    payload = cipher.nonce + tag + ciphertext
    return base64.b64encode(payload).decode("utf-8")


def decrypt_secret(encrypted_text: str) -> str:
    if not encrypted_text:
        return ""
    # 1. Try current per-machine master key
    try:
        return _decrypt_with_key(encrypted_text, _get_derived_key())
    except Exception:
        pass
    # 2. Fallback to legacy default key (supports seamless migration)
    try:
        return _decrypt_with_key(encrypted_text, _get_legacy_derived_key())
    except Exception:
        return encrypted_text


def mask_secret(text: str) -> str:
    if not text:
        return ""
    if len(text) <= 4:
        return "••••"
    return text[:2] + "••••••••" + text[-2:]


def hash_passcode(passcode: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", passcode.encode("utf-8"), salt.encode("utf-8"), 120000)
    return f"{salt}:{dk.hex()}"


def verify_passcode(passcode: str, stored_hash: str) -> bool:
    try:
        salt, hex_dk = stored_hash.split(":", 1)
        dk = hashlib.pbkdf2_hmac("sha256", passcode.encode("utf-8"), salt.encode("utf-8"), 120000)
        return hmac.compare_digest(dk.hex(), hex_dk)
    except Exception:
        return False


def create_session_token(ttl_seconds: int = 86400) -> str:
    payload = json.dumps({"exp": int(time.time()) + ttl_seconds, "nonce": secrets.token_hex(8)}).encode("utf-8")
    b64_payload = base64.urlsafe_b64encode(payload).decode("utf-8")
    sig = hmac.new(_get_derived_key(), b64_payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{b64_payload}.{sig}"


def verify_session_token(token: str) -> bool:
    try:
        b64_payload, sig = token.split(".", 1)
        expected_sig = hmac.new(_get_derived_key(), b64_payload.encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return False
        payload = json.loads(base64.urlsafe_b64decode(b64_payload.encode("utf-8")).decode("utf-8"))
        return int(payload.get("exp", 0)) > int(time.time())
    except Exception:
        return False
