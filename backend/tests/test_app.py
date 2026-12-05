def test_home_json_status(client):
    res = client.get('/', headers={'Accept': 'application/json'})
    assert res.status_code == 200
    data = res.get_json()
    assert data['service'] == 'Task Manager Pro API'
    assert data['status'] == 'operational'
    assert data['version'] == '2.0.0'
    assert 'tasks_list' in data['endpoints']
    assert 'subtasks_create' in data['endpoints']

def test_home_html_dashboard(client):
    res = client.get('/', headers={'Accept': 'text/html'})
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert 'Task Manager Pro' in html
    assert 'v2.0.0' in html
    assert 'operational' in html.lower()

def test_home_query_param_format_json(client):
    res = client.get('/?format=json', headers={'Accept': 'text/html'})
    assert res.status_code == 200
    data = res.get_json()
    assert data['version'] == '2.0.0'

def test_api_404_json_response(client):
    res = client.get('/api/nonexistent-endpoint', headers={'Accept': 'application/json'})
    assert res.status_code == 404
    data = res.get_json()
    assert data is not None
    assert 'error' in data

def test_api_405_json_response(client):
    res = client.delete('/api/auth/login')
    assert res.status_code == 405
    data = res.get_json()
    assert data is not None
    assert 'error' in data

def test_health_ok(client, monkeypatch):
    monkeypatch.delenv('APP_REVISION', raising=False)
    res = client.get('/api/health')
    assert res.status_code == 200
    data = res.get_json()
    assert data['status'] == 'ok'
    assert data['db'] == 'ok'
    assert isinstance(data['revision'], str)
    assert len(data['revision']) > 0

def test_health_revision_from_env(client, monkeypatch):
    monkeypatch.setenv('APP_REVISION', 'deadbeef1234567890')
    res = client.get('/api/health')
    assert res.status_code == 200
    data = res.get_json()
    assert data == {
        'status': 'ok',
        'db': 'ok',
        'revision': 'deadbeef1234567890',
    }

def test_health_revision_from_file(client, monkeypatch, tmp_path):
    import app as app_module
    monkeypatch.delenv('APP_REVISION', raising=False)
    fake_backend_dir = tmp_path / 'backend'
    fake_backend_dir.mkdir()
    fake_app_file = fake_backend_dir / 'app.py'
    fake_app_file.write_text('# stub', encoding='utf-8')
    (tmp_path / 'REVISION').write_text('abc1234567890\n', encoding='utf-8')
    monkeypatch.setattr(app_module, '__file__', str(fake_app_file))

    res = client.get('/api/health')
    assert res.status_code == 200
    data = res.get_json()
    assert data == {
        'status': 'ok',
        'db': 'ok',
        'revision': 'abc1234567890',
    }

def test_health_db_failure_returns_503(client, monkeypatch):
    from models import db
    monkeypatch.setenv('APP_REVISION', 'rev503test')

    def fail_execute(*args, **kwargs):
        raise RuntimeError('sensitive internal connection error string')

    monkeypatch.setattr(db.session, 'execute', fail_execute)
    res = client.get('/api/health')
    assert res.status_code == 503
    data = res.get_json()
    assert data == {
        'status': 'error',
        'db': 'error',
        'revision': 'rev503test',
    }
    assert 'sensitive' not in res.get_data(as_text=True)


