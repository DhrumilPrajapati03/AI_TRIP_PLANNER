import asyncio
import time
from uuid import UUID

import httpx
import jwt
from fastapi import HTTPException


class TokenVerifier:
    """Verify Ed25519 tokens with bounded, cached keys from the configured issuer only."""
    def __init__(self, client, settings):
        self.client, self.settings = client, settings
        self.keys, self.loaded_at = {}, float("-inf")  # never loaded
        self.lock = asyncio.Lock()

    async def _refresh(self):
        try:
            response = await self.client.get(self.settings.auth_url + "/.well-known/jwks.json")
            response.raise_for_status()
            data = response.json()
            keys = {key["kid"]: jwt.PyJWK.from_dict(key).key for key in data["keys"]
                    if key.get("kty") == "OKP" and key.get("crv") == "Ed25519"}
            if not keys:
                raise ValueError("No supported keys")
            self.keys, self.loaded_at = keys, time.monotonic()
        except (httpx.HTTPError, KeyError, ValueError, jwt.PyJWTError):
            raise HTTPException(503, "Authentication is temporarily unavailable") from None

    async def verify(self, token):
        try:
            if len(token) > 8192:
                raise ValueError("Token too long")
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            if header.get("alg") != "EdDSA" or not isinstance(kid, str) or len(kid) > 128:
                raise ValueError("Unsupported token")
            age = time.monotonic() - self.loaded_at
            if age > 300 or kid not in self.keys and age > 30:
                async with self.lock:
                    age = time.monotonic() - self.loaded_at
                    if age > 300 or kid not in self.keys and age > 30:
                        await self._refresh()
            key = self.keys.get(kid)
            if key is None:
                raise ValueError("Unknown signing key")
            payload = jwt.decode(token, key, algorithms=["EdDSA"], issuer=self.settings.auth_origin,
                audience=self.settings.auth_origin, leeway=5, options={"require": ["exp", "iat", "iss", "aud", "sub"]})
            user_id = str(UUID(payload["sub"]))
        except (jwt.PyJWTError, ValueError, KeyError, TypeError):
            raise HTTPException(401, "Your session has expired or is invalid. Please sign in again.",
                headers={"WWW-Authenticate": "Bearer"}) from None
        if payload.get("emailVerified") is not True or payload.get("banned") is True:
            raise HTTPException(403, "Verify your email before planning a trip")
        return user_id
