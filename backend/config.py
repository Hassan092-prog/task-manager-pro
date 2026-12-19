"""App settings, read from environment variables (backend/.env locally, the
project's .env in Docker). The secret fallbacks are for local development only:
set real values in .env anywhere else.
"""
import os
from datetime import timedelta

from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY', 'dev-secret-key')
    JWT_SECRET_KEY = os.environ.get('JWT_SECRET_KEY', 'jwt-secret-key')

    # DATABASE_URL picks the database; without it, SQLite in the instance folder.
    # Some hosts hand out postgres:// URLs, which SQLAlchemy only accepts as postgresql://.
    database_url = os.environ.get('DATABASE_URL')
    if database_url and database_url.startswith('postgres://'):
        database_url = database_url.replace('postgres://', 'postgresql://', 1)

    SQLALCHEMY_DATABASE_URI = database_url or 'sqlite:///taskmanager.db'
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Access tokens are short-lived; the refresh token renews them quietly.
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=int(os.environ.get('JWT_ACCESS_MINUTES', 15)))
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=int(os.environ.get('JWT_REFRESH_DAYS', 30)))
    # Tokens travel in X-Access-Token ("Bearer <jwt>") rather than Authorization.
    # Originally this kept Authorization free for nginx basic auth; the unlock gate
    # has replaced basic auth, but the header name stays so existing clients keep working.
    JWT_HEADER_NAME = 'X-Access-Token'
    JWT_HEADER_TYPE = 'Bearer'

    # Self-service sign-up is off unless explicitly enabled (existing accounts still log in)
    ALLOW_REGISTRATION = os.environ.get('ALLOW_REGISTRATION', 'false').strip().lower() in ('1', 'true', 'yes')

    # Browser origins allowed to call /api/* cross-origin (comma-separated).
    # Production is same-origin via nginx; add http://localhost:5173 in backend/.env for local dev.
    CORS_ORIGINS = [
        o.strip()
        for o in os.environ.get('CORS_ORIGINS', 'https://taskmanager.alphalabs.nurexia.co').split(',')
        if o.strip()
    ]
