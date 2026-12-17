def test_new_user_has_no_theme(client, register_and_login):
    headers = register_and_login()
    res = client.get('/api/auth/theme', headers=headers)
    assert res.status_code == 200
    assert res.get_json() == {'theme': None}


def test_save_and_read_theme(client, register_and_login):
    headers = register_and_login()
    res = client.put('/api/auth/theme', json={'mode': 'dark', 'color': 'teal'}, headers=headers)
    assert res.status_code == 200
    assert res.get_json()['theme'] == {'mode': 'dark', 'color': 'teal'}

    res = client.get('/api/auth/theme', headers=headers)
    assert res.get_json()['theme'] == {'mode': 'dark', 'color': 'teal'}


def test_custom_colour_is_lowercased(client, register_and_login):
    headers = register_and_login()
    res = client.put('/api/auth/theme', json={'mode': 'system', 'color': '#AB12Cd'}, headers=headers)
    assert res.status_code == 200
    assert res.get_json()['theme']['color'] == '#ab12cd'


def test_login_returns_saved_theme(client, register_and_login):
    headers = register_and_login()
    client.put('/api/auth/theme', json={'mode': 'light', 'color': 'rose'}, headers=headers)
    res = client.post('/api/auth/login', json={'email': 'test@example.com', 'password': 'password123'})
    assert res.get_json()['user']['theme'] == {'mode': 'light', 'color': 'rose'}


def test_bad_theme_values_are_refused(client, register_and_login):
    headers = register_and_login()
    for body in (
        {'mode': 'sepia', 'color': 'teal'},
        {'mode': 'dark', 'color': 'chartreuse'},
        {'mode': 'dark', 'color': '#12345'},
        {'mode': 'dark', 'color': 'url(javascript:alert(1))'},
        {'mode': 'dark'},
        ['dark', 'teal'],
    ):
        res = client.put('/api/auth/theme', json=body, headers=headers)
        assert res.status_code == 400, body
    assert client.get('/api/auth/theme', headers=headers).get_json() == {'theme': None}


def test_theme_is_per_user(client, register_and_login):
    first = register_and_login()
    second = register_and_login(username='other', email='other@example.com')
    client.put('/api/auth/theme', json={'mode': 'dark', 'color': 'green'}, headers=first)
    assert client.get('/api/auth/theme', headers=second).get_json() == {'theme': None}


def test_theme_needs_login(client):
    assert client.get('/api/auth/theme').status_code == 401
    assert client.put('/api/auth/theme', json={'mode': 'dark', 'color': 'teal'}).status_code == 401
