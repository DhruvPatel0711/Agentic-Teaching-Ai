import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    database_url: str
    groq_api_key: str = ""
    gemini_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"
    # Where the built scene checker is; empty means frontend/dist-validator/validate-scene.mjs.
    validator_path: str = ""
    # Optional tracing in LangSmith (a cloud service). Off by default: traces include prompts
    # and your material, so leave it off when working with private documents.
    langsmith_tracing: bool = False
    langsmith_api_key: str = ""
    langsmith_project: str = "tutor"


settings = Settings()  # type: ignore[call-arg]  # values come from .env

# LangChain reads tracing settings from the process environment, not from our Settings object.
if settings.langsmith_tracing and settings.langsmith_api_key:
    os.environ["LANGSMITH_TRACING"] = "true"
    os.environ["LANGSMITH_API_KEY"] = settings.langsmith_api_key
    os.environ["LANGSMITH_PROJECT"] = settings.langsmith_project
else:
    os.environ["LANGSMITH_TRACING"] = "false"
