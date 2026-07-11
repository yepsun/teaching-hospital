from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    # SQLite Database (本地文件存储，替代 MySQL)
    sqlite_db_path: str = "threestages.db"

    # API Keys
    ark_api_key: str = "42711832-7cc3-4514-97c4-8ea3fdf9f1d4"
    dashscope_api_key: str = "sk-20398621252e4043a10354087ecf4fed"
    deepseek_api_key: str = "sk-41144b59c53c4909b70aa3e8a1727e89"

    # API Base URLs
    ark_base_url: str = "https://ark.cn-beijing.volces.com/api/v3"
    deepseek_base_url: str = "https://api.deepseek.com/v1"

    # Model Names
    deepseek_model: str = "deepseek-v4-flash"
    deepseek_case_model: str = "deepseek-v4-flash"

    # CORS
    cors_origins: list = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174", "http://localhost:5175", "http://127.0.0.1:5175"]

    class Config:
        env_file = ".env"

@lru_cache()
def get_settings():
    return Settings()
