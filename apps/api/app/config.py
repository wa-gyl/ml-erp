from decimal import Decimal

from pydantic import Field
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_ENV: str = "production"
    ERP_CODESPACE: str = ""
    OWNER_USERNAME: str = "owner"
    OWNER_PASSWORD_HASH: str = ""
    JWT_SECRET: str = ""
    ML_CLIENT_ID: str = ""
    ML_CLIENT_SECRET: str = ""
    ML_REDIRECT_URI: str = ""
    ML_TOKEN_KEY: str = ""
    ML_FREE_SHIPPING_BRL: Decimal = Field(Decimal("8.00"), ge=0, max_digits=12, decimal_places=2)
    APP_VERSION: str = "0.1.0"
    POSTGRES_HOST: str
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str
    POSTGRES_DB: str
    FEATURE_SHIPPING_LABEL: bool = False
    FEATURE_INVOICE: bool = False
    FEATURE_TAX: bool = False


settings = Settings()

TENANT_ID = 1
STORE_ID = 1
