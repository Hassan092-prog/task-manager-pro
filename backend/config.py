import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()

class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY', 'dev-secret-key')
    JWT_SECRET_KEY = os.environ.get('JWT_SECRET_KEY', 'jwt-secret-key')
    
    # Handle PostgreSQL URL format
    database_url = os.environ.get('DATABASE_URL')
    if database_url and database_url.startswith('postgres://'):
        database_url = database_url.replace('postgres://', 'postgresql://', 1)
    
    SQLALCHEMY_DATABASE_URI = database_url or 'sqlite:///taskmanager.db'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=int(os.environ.get('JWT_ACCESS_MINUTES', 15)))
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=int(os.environ.get('JWT_REFRESH_DAYS', 30)))
    # Tokens travel in X-Access-Token ("Bearer <jwt>") so the Authorization header
    # stays free for nginx basic auth in front of the app.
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
