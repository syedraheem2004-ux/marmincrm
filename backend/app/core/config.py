import re
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "Marmin Connect"
    SINGLE_ADMIN: bool = True
    SINGLE_ADMIN_ID: int | None = None
    APP_VERSION: str = "1.0.0"
    APP_ENV: str = "development"

    # Database configuration
    DB_HOST: str = "localhost"
    DB_PORT: int = 5432
    DB_NAME: str = "marmin_crm"
    DB_USER: str = "postgres"
    DB_PASSWORD: str

    # Authentication configuration
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    @model_validator(mode="after")
    def guard_staging(self):
        if self.APP_ENV == "staging":
            host = self.DB_HOST
            if not (
                re.fullmatch(r"ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech", host)
                and "-pooler." not in host
                and self.DB_NAME == "marmin_uat"
                and self.DB_USER != "postgres"
                and self.DB_PORT == 5432
                and len(self.JWT_SECRET_KEY) >= 32
                and self.DB_PASSWORD
            ):
                raise ValueError(
                    "Staging requires direct Neon host, marmin_uat, dedicated credentials and a strong JWT key"
                )
        return self

    model_config = SettingsConfigDict(
        hide_input_in_errors=True,
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
    )


settings = Settings()
