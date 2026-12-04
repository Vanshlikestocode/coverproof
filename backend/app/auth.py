import hashlib
import hmac
import ipaddress
import os
import secrets
import time
from datetime import timedelta

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, func, select

from .db import HOSTED, Attempt, SessionLocal, User, now

JWT_SECRET = os.environ.get("JWT_SECRET", "")
if HOSTED and JWT_SECRET and (len(JWT_SECRET) < 32 or "change-me" in JWT_SECRET):
    raise RuntimeError("JWT_SECRET is too weak for production: use 32+ random characters, not the example value")
if not JWT_SECRET:
    if HOSTED:
        # A random per-instance secret would sign out users at random across serverless instances.
        raise RuntimeError("JWT_SECRET must be set in production")
    JWT_SECRET = secrets.token_urlsafe(32)  # dev only: tokens reset on restart
JWT_TTL = 60 * 60 * 12
bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
    except ValueError:
        return False
    test = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
    return hmac.compare_digest(test.hex(), digest)


def issue_token(user: User) -> str:
    now = int(time.time())
    return jwt.encode({"sub": str(user.id), "iat": now, "exp": now + JWT_TTL}, JWT_SECRET, algorithm="HS256")


def current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    try:
        payload = jwt.decode(creds.credentials, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from None
    with SessionLocal() as db:
        user = db.get(User, int(payload["sub"]))
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User no longer exists")
    return user


ON_VERCEL = bool(os.environ.get("VERCEL"))


def client_ip(request: Request) -> str:
    """Vercel's edge overwrites x-real-ip with the connecting client; anywhere else the header is attacker-controlled,
    so only the socket peer counts. IPv6 clients are bucketed by /64, the block one host typically controls."""
    ip = (request.headers.get("x-real-ip") if ON_VERCEL else None) or (request.client.host if request.client else "unknown")
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return ip[:64]
    return str(ipaddress.ip_network(f"{addr}/64", strict=False)) if addr.version == 6 else ip


def throttle(key: str, limit: int, window: int) -> None:
    """Record an attempt, then refuse if more than `limit` happened in `window` seconds.
    Insert-then-count means concurrent requests see each other, so a burst cannot slip past
    the limit the way check-then-increment can."""
    cutoff = now() - timedelta(seconds=window)
    with SessionLocal() as db:
        db.execute(delete(Attempt).where(Attempt.key == key, Attempt.at < cutoff))
        if secrets.randbelow(50) == 0:  # keys from attacker-chosen emails/IPs are never revisited: purge stale rows globally
            db.execute(delete(Attempt).where(Attempt.at < now() - timedelta(days=1)))
        db.add(Attempt(key=key))
        db.commit()
        n = db.scalar(select(func.count()).select_from(Attempt).where(Attempt.key == key, Attempt.at >= cutoff))
    if n > limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts, try again in a few minutes")


def clear_attempts(key: str) -> None:
    with SessionLocal() as db:
        db.execute(delete(Attempt).where(Attempt.key == key))
        db.commit()


# Verified against when the email is unknown, so a miss costs the same scrypt time as a hit.
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))
