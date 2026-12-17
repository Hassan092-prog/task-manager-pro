from flask import Blueprint, request, jsonify, current_app
from flask_bcrypt import Bcrypt
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    jwt_required,
    get_jwt_identity
)
import json
import re

from models import db, User

auth = Blueprint('auth', __name__)
bcrypt = Bcrypt()

@auth.route('/register', methods=['POST'])
def register():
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
        
        # Check if user already exists
        if User.query.filter_by(email=email).first():
            return jsonify({'error': 'Email already registered'}), 400
        if User.query.filter_by(username=username).first():
            return jsonify({'error': 'Username already taken'}), 400

        # Create new user
        hashed_password = bcrypt.generate_password_hash(password).decode('utf-8')
        user = User(
            username=username,
            email=email,
            password=hashed_password
        )
        
        db.session.add(user)
        db.session.commit()

        # Convert user.id to string for JWT tokens
        access_token = create_access_token(identity=str(user.id))
        refresh_token = create_refresh_token(identity=str(user.id))

        return jsonify({
            'message': 'User created successfully',
            'access_token': access_token,
            'refresh_token': refresh_token,
            'user': user.to_dict()
        }), 201

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@auth.route('/login', methods=['POST'])
def login():
    try:
        data = request.get_json() or {}
        email = (data.get('email') or '').strip().lower()
        password = data.get('password')

        if not email or not password:
            return jsonify({'error': 'Email and password are required'}), 400

        user = User.query.filter_by(email=email).first()

        if user and bcrypt.check_password_hash(user.password, password):
            access_token = create_access_token(identity=str(user.id))
            refresh_token = create_refresh_token(identity=str(user.id))
            return jsonify({
                'message': 'Login successful',
                'access_token': access_token,
                'refresh_token': refresh_token,
                'user': user.to_dict()
            }), 200
        else:
            return jsonify({'error': 'Invalid email or password'}), 401

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@auth.route('/refresh', methods=['POST'])
@jwt_required(refresh=True)
def refresh():
    try:
        current_user_id = get_jwt_identity()
        user = db.session.get(User, int(current_user_id))
        if not user:
            return jsonify({'error': 'User not found'}), 404

        new_access_token = create_access_token(identity=str(current_user_id))
        return jsonify({
            'access_token': new_access_token
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@auth.route('/protected', methods=['GET'])
@jwt_required()
def protected():
    try:
        current_user_id = get_jwt_identity()
        user = db.session.get(User, int(current_user_id))
        if user:
            return jsonify({'message': f'Hello {user.username}!', 'user': user.to_dict()})
        else:
            return jsonify({'error': 'User not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# Appearance: one of these modes, and a named colour or a custom #rrggbb.
THEME_MODES = {'light', 'dark', 'system'}
THEME_COLORS = {'blue', 'teal', 'green', 'amber', 'rose', 'purple', 'slate', 'brown'}
HEX_COLOR = re.compile(r'^#[0-9a-fA-F]{6}$')


@auth.route('/theme', methods=['GET'])
@jwt_required()
def get_theme():
    user = db.session.get(User, int(get_jwt_identity()))
    if not user:
        return jsonify({'error': 'User not found'}), 404
    return jsonify({'theme': user.theme_dict()}), 200


@auth.route('/theme', methods=['PUT'])
@jwt_required()
def save_theme():
    user = db.session.get(User, int(get_jwt_identity()))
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
