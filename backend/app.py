"""Flask application factory, start-up schema migration and the service routes
(status page at /, /api/health, JSON error pages).

Run in Docker with gunicorn (see Dockerfile). Locally: `python app.py` on port 5001.
"""
import os
from pathlib import Path

from flask import Flask, request, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from sqlalchemy import text

from auth import auth
from config import Config
from models import db
from routes import tasks

VERSION = '2.0.0'

# Columns added to the task table after it first shipped. db.create_all() never
# changes an existing table, so on start-up any missing ones are added here.
TASK_COLUMNS = {
    'priority': "VARCHAR(20) DEFAULT 'medium'",
    'category': "VARCHAR(50) DEFAULT 'General'",
    'status': "VARCHAR(20) DEFAULT 'todo'",
    'subtasks': "TEXT DEFAULT '[]'",
    'updated_at': 'DATETIME',
    'completed_at': 'DATETIME',
}

# Fill the new columns for rows created before they existed.
TASK_BACKFILL = [
    "UPDATE task SET status = 'done' WHERE completed = 1 AND (status IS NULL OR status = 'todo');",
    "UPDATE task SET status = 'todo' WHERE status IS NULL;",
    "UPDATE task SET subtasks = '[]' WHERE subtasks IS NULL;",
    "UPDATE task SET updated_at = created_at WHERE updated_at IS NULL;",
    "UPDATE task SET completed_at = updated_at WHERE completed = 1 AND completed_at IS NULL;",
]


def migrate_sqlite():
    """Bring an older SQLite database up to the current schema. Safe to run on
    every start. On a non-SQLite database the PRAGMA fails and this does nothing."""
    try:
        with db.engine.connect() as conn:
            existing = {row[1] for row in conn.execute(text("PRAGMA table_info(task);")).fetchall()}
            if existing:
                for column, definition in TASK_COLUMNS.items():
                    if column not in existing:
                        conn.execute(text(f"ALTER TABLE task ADD COLUMN {column} {definition};"))
                for statement in TASK_BACKFILL:
                    conn.execute(text(statement))
                conn.commit()
    except Exception:
        pass  # Non-SQLite or already migrated

    try:
        with db.engine.connect() as conn:
            user_cols = {row[1] for row in conn.execute(text('PRAGMA table_info("user");')).fetchall()}
            if user_cols and 'theme' not in user_cols:
                conn.execute(text('ALTER TABLE "user" ADD COLUMN theme TEXT;'))
                conn.commit()
    except Exception:
        pass  # Non-SQLite or already migrated


def wants_json():
    """API paths and clients asking for JSON get JSON errors; others get Flask's pages."""
    return request.path.startswith('/api/') or request.headers.get('Accept') == 'application/json'


def read_revision():
    """The deployed git revision: APP_REVISION, else a REVISION file next to backend/."""
    revision = os.environ.get('APP_REVISION', '').strip()
    if not revision:
        rev_file = Path(__file__).resolve().parent.parent / 'REVISION'
        try:
            if rev_file.is_file():
                revision = rev_file.read_text(encoding='utf-8').strip()
        except OSError:
            revision = ''
    return revision or 'unknown'


def create_app(test_config=None):
    """Build the Flask app. test_config overrides Config (the tests use an in-memory DB)."""
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    db.init_app(app)
    JWTManager(app)
    # CORS only for the API, only for configured origins (production is same-origin)
    CORS(app, resources={r"/api/*": {"origins": app.config.get('CORS_ORIGINS', [])}})

    app.register_blueprint(auth, url_prefix='/api/auth')
    app.register_blueprint(tasks, url_prefix='/api')

    with app.app_context():
        db.create_all()
        migrate_sqlite()

    @app.route('/')
    def home():
        """Status page for people, or a JSON summary (Accept: application/json or ?format=json).
        Not reachable from the internet: the frontend nginx only forwards /api/."""
        if 'text/html' in request.headers.get('Accept', '') and request.args.get('format') != 'json':
            return STATUS_PAGE, 200

        return jsonify({
            'service': 'Task Manager Pro API',
            'status': 'operational',
            'version': VERSION,
            'documentation': 'https://github.com/Hassan092-prog/task-manager-pro',
            'endpoints': {
                'auth_register': 'POST /api/auth/register',
                'auth_login': 'POST /api/auth/login',
                'auth_refresh': 'POST /api/auth/refresh',
                'auth_protected': 'GET /api/auth/protected',
                'auth_theme': 'GET|PUT /api/auth/theme',
                'health': 'GET /api/health',
                'tasks_list': 'GET /api/tasks',
                'tasks_create': 'POST /api/tasks',
                'tasks_update': 'PUT /api/tasks/<id>',
                'tasks_delete': 'DELETE /api/tasks/<id>',
                'subtasks_create': 'POST /api/tasks/<id>/subtasks',
                'subtasks_update': 'PUT /api/tasks/<id>/subtasks/<subtask_id>',
                'subtasks_delete': 'DELETE /api/tasks/<id>/subtasks/<subtask_id>',
            },
        }), 200

    @app.route('/api/health', methods=['GET'])
    def health():
        """Unauthenticated probe used by the Docker healthcheck: database reachable,
        plus the deployed revision. Never includes error details."""
        revision = read_revision()
        try:
            db.session.execute(text('SELECT 1'))
            return jsonify({'status': 'ok', 'db': 'ok', 'revision': revision}), 200
        except Exception:
            db.session.rollback()
            return jsonify({'status': 'error', 'db': 'error', 'revision': revision}), 503

    @app.errorhandler(404)
    def handle_not_found(e):
        if wants_json():
            return jsonify({'error': 'Resource not found'}), 404
        return e

    @app.errorhandler(405)
    def handle_method_not_allowed(e):
        if wants_json():
            return jsonify({'error': 'Method not allowed'}), 405
        return e

    @app.errorhandler(500)
    def handle_internal_server_error(e):
        if wants_json():
            return jsonify({'error': 'Internal server error'}), 500
        return e

    return app


# Self-contained status page shown at / (see home()).
STATUS_PAGE = '''<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Task Manager Pro — API Engine</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg: #090d16;
            --surface: #101726;
            --border: rgba(255, 255, 255, 0.08);
            --text-primary: #f8fafc;
            --text-secondary: #94a3b8;
            --accent: #6366f1;
            --emerald: #10b981;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
            background: var(--bg);
            color: var(--text-primary);
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 2rem;
            line-height: 1.6;
        }
        .container {
            max-width: 680px;
            width: 100%;
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 16px;
            padding: 2.5rem;
            box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
            position: relative;
            overflow: hidden;
        }
        .container::before {
            content: '';
            position: absolute;
            top: 0; left: 0; right: 0; height: 3px;
            background: linear-gradient(90deg, #6366f1, #10b981, #06b6d4);
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 2rem;
            flex-wrap: wrap;
            gap: 1rem;
        }
        .brand {
            font-size: 1.4rem;
            font-weight: 700;
            letter-spacing: -0.02em;
            display: flex;
            align-items: center;
            gap: 0.6rem;
        }
        .badge {
            display: inline-flex;
            align-items: center;
            gap: 0.4rem;
            background: rgba(16, 185, 129, 0.12);
            border: 1px solid rgba(16, 185, 129, 0.25);
            color: #34d399;
            padding: 0.35rem 0.75rem;
            border-radius: 9999px;
            font-size: 0.8rem;
            font-weight: 600;
        }
        .pulse {
            width: 8px; height: 8px;
            background: #10b981;
            border-radius: 50%;
            box-shadow: 0 0 10px #10b981;
        }
        p.desc {
            color: var(--text-secondary);
            font-size: 0.95rem;
            margin-bottom: 2rem;
        }
        .endpoints-title {
            font-size: 0.8rem;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--text-secondary);
            font-weight: 700;
            margin-bottom: 1rem;
        }
        .endpoint-grid {
            display: flex;
            flex-direction: column;
            gap: 0.6rem;
            margin-bottom: 2rem;
        }
        .endpoint-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid var(--border);
            padding: 0.65rem 1rem;
            border-radius: 8px;
            font-family: 'JetBrains Mono', monospace;
            font-size: 0.85rem;
        }
        .method {
            font-weight: 700;
            padding: 0.2rem 0.5rem;
            border-radius: 4px;
            font-size: 0.75rem;
        }
        .method.get { background: rgba(56, 189, 248, 0.15); color: #38bdf8; }
        .method.post { background: rgba(16, 185, 129, 0.15); color: #34d399; }
        .method.put { background: rgba(245, 158, 11, 0.15); color: #fbbf24; }
        .method.del { background: rgba(244, 63, 94, 0.15); color: #fb7185; }
        .footer {
            border-top: 1px solid var(--border);
            padding-top: 1.25rem;
            display: flex;
            justify-content: space-between;
            color: var(--text-secondary);
            font-size: 0.8rem;
            flex-wrap: wrap;
            gap: 0.5rem;
        }
        .footer a {
            color: var(--accent);
            text-decoration: none;
            font-weight: 600;
        }
        .footer a:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div class="brand">
                <span>⚡</span> Task Manager Pro <span style="font-weight:400; color:var(--text-secondary); font-size:1rem;">API</span>
            </div>
            <div class="badge">
                <span class="pulse"></span> Operational v2.0.0
            </div>
        </div>
        <p class="desc">REST API behind Task Manager Pro. Every task endpoint needs a JWT from /api/auth/login.</p>

        <div class="endpoints-title">Active API Endpoints</div>
        <div class="endpoint-grid">
            <div class="endpoint-row">
                <span><span class="method post">POST</span> /api/auth/register</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Account Setup</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method post">POST</span> /api/auth/login</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">JWT Issuance</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method post">POST</span> /api/auth/refresh</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Token Rotation</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method get">GET</span> /api/auth/protected</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Session Verify</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method get">GET</span> /api/tasks</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Filter & Sort</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method post">POST</span> /api/tasks</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Create Task</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method put">PUT</span> <span class="method del">DEL</span> /api/tasks/&lt;id&gt;</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Mutation & Delete</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method post">POST</span> <span class="method put">PUT</span> <span class="method del">DEL</span> /api/tasks/&lt;id&gt;/subtasks</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Subtasks Checklist</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method get">GET</span> <span class="method put">PUT</span> /api/auth/theme</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Appearance</span>
            </div>
            <div class="endpoint-row">
                <span><span class="method get">GET</span> /api/health</span>
                <span style="color:var(--text-secondary); font-size:0.75rem;">Health Check</span>
            </div>
        </div>

        <div class="footer">
            <span>Format: <a href="/?format=json">View JSON Status</a></span>
        </div>
    </div>
</body>
</html>'''


if __name__ == '__main__':
    # Local development only; the container runs gunicorn instead.
    app = create_app()
    port = int(os.environ.get('PORT', 5001))
    app.run(host='0.0.0.0', port=port, debug=True)
