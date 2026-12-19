"""Account endpoints (mounted under /api/auth): sign-up, sign-in, token refresh
and the saved appearance (theme).

Sign-in returns two JWTs: a short-lived access token for API calls and a
long-lived refresh token used only to get a new access token. Lifetimes are set
in config.py. The identity inside both tokens is the user id as a string.
"""
import json
import re

from flask import Blueprint, request, jsonify, current_app
from flask_bcrypt import Bcrypt
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    jwt_required,
    get_jwt_identity,
)

from models import db, User

auth = Blueprint('auth', __name__)
bcrypt = Bcrypt()

# Appearance: one of these modes, and a named colour or a custom #rrggbb.
# The frontend's utils/theme.js has the matching list of colours.
THEME_MODES = {'light', 'dark', 'system'}
THEME_COLORS = {'blue', 'teal', 'green', 'amber', 'rose', 'purple', 'slate', 'brown'}
HEX_COLOR = re.compile(r'^#[0-9a-fA-F]{6}$')


def token_response(user, message, status):
    """The response for a successful sign-up or sign-in: both tokens plus the user."""
    return jsonify({
        'message': message,
        'access_token': create_access_token(identity=str(user.id)),
        'refresh_token': create_refresh_token(identity=str(user.id)),
        'user': user.to_dict(),
    }), status


def signed_in_user():
    """The User row for the current access token, or None if the account is gone."""
    return db.session.get(User, int(get_jwt_identity()))


@auth.route('/register', methods=['POST'])
def register():
    """Create an account. Off unless ALLOW_REGISTRATION is set (see config.py)."""
    if not current_app.config.get('ALLOW_REGISTRATION', False):
        return jsonify({'error': 'Registration is disabled'}), 403

    try:
        data = request.get_json() or {}
        username = (data.get('username') or '').strip()
        email = (data.get('email') or '').strip().lower()
        password = data.get('password')

        if not username or not email or not password:
            return jsonify({'error': 'Username, email, and password are required'}), 400
        if len(username) < 2 or len(username) > 80:
            return jsonify({'error': 'Username must be between 2 and 80 characters'}), 400
        if '@' not in email or '.' not in email.split('@')[-1]:
            return jsonify({'error': 'Valid email address is required'}), 400
        if len(str(password)) < 6:
            return jsonify({'error': 'Password must contain at least 6 characters'}), 400

        if User.query.filter_by(email=email).first():
            return jsonify({'error': 'Email already registered'}), 400
        if User.query.filter_by(username=username).first():
            return jsonify({'error': 'Username already taken'}), 400

        user = User(
            username=username,
            email=email,
            password=bcrypt.generate_password_hash(password).decode('utf-8'),
        )
        db.session.add(user)
        db.session.commit()

        return token_response(user, 'User created successfully', 201)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@auth.route('/login', methods=['POST'])
def login():
    """Sign in with email and password. The same error is returned for an unknown
    email and a wrong password, so the response doesn't reveal which accounts exist."""
    try:
        data = request.get_json() or {}
        email = (data.get('email') or '').strip().lower()
        password = data.get('password')

        if not email or not password:
            return jsonify({'error': 'Email and password are required'}), 400

        user = User.query.filter_by(email=email).first()
        if user and bcrypt.check_password_hash(user.password, password):
            return token_response(user, 'Login successful', 200)
        return jsonify({'error': 'Invalid email or password'}), 401
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@auth.route('/refresh', methods=['POST'])
@jwt_required(refresh=True)
def refresh():
    """Swap a refresh token for a new access token."""
    try:
        user_id = get_jwt_identity()
        if not db.session.get(User, int(user_id)):
            return jsonify({'error': 'User not found'}), 404
        return jsonify({'access_token': create_access_token(identity=str(user_id))}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@auth.route('/protected', methods=['GET'])
@jwt_required()
def protected():
    """Check that the access token is valid and return the signed-in user."""
    try:
        user = signed_in_user()
        if user:
            return jsonify({'message': f'Hello {user.username}!', 'user': user.to_dict()})
        return jsonify({'error': 'User not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@auth.route('/theme', methods=['GET'])
@jwt_required()
def get_theme():
    """The saved appearance, or {"theme": null} if the user never chose one."""
    user = signed_in_user()
    if not user:
        return jsonify({'error': 'User not found'}), 404
    return jsonify({'theme': user.theme_dict()}), 200


@auth.route('/theme', methods=['PUT'])
@jwt_required()
def save_theme():
    """Save the appearance: {"mode": "light|dark|system", "color": name or #rrggbb}."""
    user = signed_in_user()
    if not user:
        return jsonify({'error': 'User not found'}), 404

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'Expected a JSON object'}), 400
    mode = data.get('mode')
    color = data.get('color')
    if mode not in THEME_MODES:
        return jsonify({'error': 'mode must be light, dark or system'}), 400
    if not isinstance(color, str) or not (color in THEME_COLORS or HEX_COLOR.match(color)):
        return jsonify({'error': 'color must be a named colour or #rrggbb'}), 400

    theme = {'mode': mode, 'color': color.lower()}
    user.theme = json.dumps(theme)
    db.session.commit()
    return jsonify({'theme': theme}), 200
