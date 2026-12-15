import time
import unittest
from unittest.mock import patch

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import HTTPException

from backend.auth import TokenVerifier
from backend.settings import Settings


class NeonTokenTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.key = Ed25519PrivateKey.generate()
        self.jwk = jwt.algorithms.OKPAlgorithm.to_jwk(self.key.public_key(), as_dict=True)
        self.jwk.update(kid="key-1", alg="EdDSA", use="sig")
        self.fetches = 0
        def serve(request):
            self.fetches += 1
            return httpx.Response(200, json={"keys": [self.jwk]})
        self.client = httpx.AsyncClient(transport=httpx.MockTransport(serve))
        self.settings = Settings("postgresql://test", "https://auth.example.com/neondb/auth", "key", ())
        self.verifier = TokenVerifier(self.client, self.settings)

    async def asyncTearDown(self):
        await self.client.aclose()

    def token(self, **changes):
        payload = {"sub": "00000000-0000-4000-8000-000000000001", "emailVerified": True,
            "banned": False, "iat": int(time.time()), "exp": int(time.time()) + 300,
            "iss": self.settings.auth_origin, "aud": self.settings.auth_origin, **changes}
        return jwt.encode(payload, self.key, algorithm="EdDSA", headers={"kid": "key-1"})

    async def test_valid_signature_and_key_cache(self):
        self.assertEqual(await self.verifier.verify(self.token()), "00000000-0000-4000-8000-000000000001")
        await self.verifier.verify(self.token())
        self.assertEqual(self.fetches, 1)

    async def test_keys_load_on_a_machine_that_has_just_started(self):
        # time.monotonic() can count from boot, so it is close to zero on a fresh server.
        with patch("backend.auth.time.monotonic", return_value=5.0):
            await self.verifier.verify(self.token())
        self.assertEqual(self.fetches, 1)

    async def test_expiry_issuer_audience_and_subject_are_checked(self):
        for change in ({"exp": 1}, {"iss": "https://attacker.test"}, {"aud": "other"}, {"sub": "invalid"}):
            with self.subTest(change=change), self.assertRaises(HTTPException) as caught:
                await self.verifier.verify(self.token(**change))
            self.assertEqual(caught.exception.status_code, 401)

    async def test_forged_signature_and_algorithm_are_rejected(self):
        forged = jwt.encode({"sub": "stolen-user", "exp": int(time.time()) + 300}, "a" * 32, algorithm="HS256", headers={"kid": "key-1"})
        with self.assertRaises(HTTPException) as caught:
            await self.verifier.verify(forged)
        self.assertEqual(caught.exception.status_code, 401)
        other_key = Ed25519PrivateKey.generate()
        forged = jwt.encode({"sub": "stolen-user"}, other_key, algorithm="EdDSA", headers={"kid": "key-1"})
        with self.assertRaises(HTTPException) as caught:
            await self.verifier.verify(forged)
        self.assertEqual(caught.exception.status_code, 401)

    async def test_unverified_and_banned_accounts_rejected(self):
        for change in ({"emailVerified": False}, {"banned": True}):
            with self.subTest(change=change), self.assertRaises(HTTPException) as caught:
                await self.verifier.verify(self.token(**change))
            self.assertEqual(caught.exception.status_code, 403)

    async def test_unknown_key_does_not_cause_unbounded_network_requests(self):
        await self.verifier.verify(self.token())
        for _ in range(5):
            token = jwt.encode({"sub": "unknown"}, self.key, algorithm="EdDSA", headers={"kid": "random"})
            with self.assertRaises(HTTPException):
                await self.verifier.verify(token)
        self.assertEqual(self.fetches, 1)
