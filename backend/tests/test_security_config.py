"""Registration switch and CORS origin restrictions."""
import pytest

from models import db, User
from auth import bcrypt

ALLOWED = 'https://taskmanager.alphalabs.nurexia.co'


@pytest.fixture
def closed_app(app):
    """Same app, with self-service registration turned off (the production default)."""
    app.config['ALLOW_REGISTRATION'] = False
    return app


def test_registration_disabled_returns_403(closed_app):
    client = closed_app.test_client()
    res = client.post('/api/auth/register', json={
        'username': 'intruder',
        'email': 'intruder@example.com',
        'password': 'password123',
    })
    assert res.status_code == 403
    assert res.get_json() == {'error': 'Registration is disabled'}
    assert User.query.filter_by(email='intruder@example.com').first() is None


def test_existing_account_logs_in_when_registration_disabled(closed_app):
    db.session.add(User(
        username='owner',
        email='owner@example.com',
        password=bcrypt.generate_password_hash('password123').decode('utf-8'),
    ))
    db.session.commit()

    client = closed_app.test_client()
    res = client.post('/api/auth/login', json={'email': 'owner@example.com', 'password': 'password123'})
    assert res.status_code == 200
    assert 'access_token' in res.get_json()


def test_registration_defaults_to_disabled(monkeypatch):
    monkeypatch.delenv('ALLOW_REGISTRATION', raising=False)
    import importlib
    import config
    importlib.reload(config)
    try:
        assert config.Config.ALLOW_REGISTRATION is False
        assert config.Config.CORS_ORIGINS == [ALLOWED]
    finally:
        importlib.reload(config)


def test_cors_allows_configured_origin(client):
    res = client.get('/api/health', headers={'Origin': ALLOWED})
    assert res.headers.get('Access-Control-Allow-Origin') == ALLOWED


def test_cors_rejects_other_origins(client):
    res = client.get('/api/health', headers={'Origin': 'https://evil.example.com'})
    assert 'Access-Control-Allow-Origin' not in res.headers


def test_cors_preflight_only_for_configured_origin(client):
    ok = client.options('/api/tasks', headers={
        'Origin': ALLOWED,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'X-Access-Token, Content-Type',
    })
    assert ok.headers.get('Access-Control-Allow-Origin') == ALLOWED

    bad = client.options('/api/tasks', headers={
        'Origin': 'https://evil.example.com',
        'Access-Control-Request-Method': 'POST',
    })
    assert 'Access-Control-Allow-Origin' not in bad.headers


def test_token_is_read_from_x_access_token_not_authorization(client, register_and_login):
    """Authorization is reserved for nginx basic auth; the JWT travels in X-Access-Token."""
    headers = register_and_login()
    token = headers['X-Access-Token']

    ok = client.get('/api/auth/protected', headers={'X-Access-Token': token})
    assert ok.status_code == 200

    # A basic-auth header alongside the token must not break the request
    both = client.get('/api/auth/protected', headers={
        'X-Access-Token': token,
        'Authorization': 'Basic aGFzc2FuOnNlY3JldA==',
    })
    assert both.status_code == 200

    # The same token in Authorization is ignored
    wrong = client.get('/api/auth/protected', headers={'Authorization': token})
    assert wrong.status_code == 401
