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

    def seller_page(self, token, seller, page):
        with httpx.Client(base_url="https://api.mercadolibre.com", timeout=12,
                          headers={"Authorization": f"Bearer {token}"}) as client:
            def get(path, **params):
                result = client.get(path, params=params)
                result.raise_for_status()
                return result.json()

            profile = get("/users/me")
            if profile["id"] != seller or profile["site_id"] != "MLB":
                raise ValueError("seller mismatch")
            offset = page * 20
            orders = get("/orders/search", seller=seller, sort="date_desc", offset=offset, limit=20)
            items = get(f"/users/{seller}/items/search", offset=offset, limit=20)
            ids = items["results"]
            details = get("/items", ids=",".join(ids),
                          attributes="id,title,seller_id,status,available_quantity,price,currency_id") if ids else []
            if len(details) != len(ids) or any(row["code"] != 200 for row in details):
                raise ValueError("incomplete items")
            return profile, orders, items, [row["body"] for row in details]
