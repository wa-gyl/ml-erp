from urllib.parse import urlencode

import httpx

from app.config import settings
from integrations.base import PlatformAdapter


class MercadoLivre(PlatformAdapter):
    def __init__(self, client_id, client_secret):
        self.client_id = client_id
        self.client_secret = client_secret

    def authorization_url(self, state: str, challenge: str) -> str:
        query = urlencode({
            "response_type": "code", "client_id": self.client_id,
            "redirect_uri": settings.ML_REDIRECT_URI, "state": state,
            "code_challenge": challenge, "code_challenge_method": "S256",
        })
        return "https://auth.mercadolivre.com.br/authorization?" + query

    def _token(self, **grant) -> dict:
        result = httpx.post(
            "https://api.mercadolibre.com/oauth/token",
            data={"client_id": self.client_id, "client_secret": self.client_secret,
                  **grant}, timeout=10,
        )
        result.raise_for_status()
        return result.json()

    def exchange(self, code: str, verifier: str) -> dict:
        return self._token(grant_type="authorization_code", code=code, code_verifier=verifier,
                           redirect_uri=settings.ML_REDIRECT_URI)

    def refresh(self, refresh_token: str) -> dict:
        return self._token(grant_type="refresh_token", refresh_token=refresh_token)
