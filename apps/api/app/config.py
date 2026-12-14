from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_ENV: str = "production"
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
