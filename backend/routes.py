"""Task endpoints (mounted under /api).

Every query is scoped to the signed-in user, so one account can never read or
change another account's tasks. Subtasks are stored as a JSON list on the task
row: [{"id": str, "title": str, "completed": bool}, ...].
"""
from datetime import datetime, timezone
import uuid

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy.orm.attributes import flag_modified

from models import db, Task

tasks = Blueprint('tasks', __name__)

PRIORITIES = ['low', 'medium', 'high', 'urgent']
STATUSES = ['todo', 'in_progress', 'done']
BAD_DUE_DATE = 'Invalid due date format. Expected ISO 8601 string'


def parse_due_date(raw):
    """ISO 8601 string -> naive UTC datetime (how dates are stored). A string without an
    offset is taken as UTC. Raises ValueError or TypeError on bad input."""
    value = datetime.fromisoformat(str(raw).replace('Z', '+00:00'))
    if value.tzinfo is not None:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


def current_user_id():
    """The signed-in user's id (JWT identities are stored as strings)."""
    return int(get_jwt_identity())


def find_own_task(task_id):
    """The task with this id if it belongs to the signed-in user, else None."""
    return Task.query.filter_by(id=task_id, user_id=current_user_id()).first()


def new_subtask_id(raw_id):
    """Keep a client-supplied id (offline-created subtasks bring their own), or make one."""
    sid = str(raw_id).strip() if raw_id else ''
    return sid or uuid.uuid4().hex[:8]


def clean_subtasks(raw):
    """Turn whatever the client sent into a valid subtask list. Entries without a
    title are dropped; anything that isn't a list becomes an empty list."""
    cleaned = []
    if isinstance(raw, list):
        for s in raw:
            if isinstance(s, dict) and s.get('title', '').strip():
                cleaned.append({
                    'id': new_subtask_id(s.get('id')),
                    'title': s['title'].strip(),
                    'completed': bool(s.get('completed', False)),
                })
    return cleaned


def save_subtasks(task, subtasks):
    """Store a new subtask list. SQLAlchemy doesn't notice changes inside a JSON
    column by itself, hence flag_modified."""
    task.subtasks = subtasks
    flag_modified(task, 'subtasks')
    task.updated_at = datetime.now(timezone.utc)
    db.session.commit()


@tasks.route('/tasks', methods=['GET'])
@jwt_required()
def get_tasks():
    """List the user's tasks. Optional filters: status, priority, category,
    completed (true/false) and search (title or description). sort_by=due_date
    sorts by due date (no date last); anything else sorts newest first."""
    try:
        query = Task.query.filter_by(user_id=current_user_id())

        status = request.args.get('status')
        if status:
            query = query.filter_by(status=status.lower())

        priority = request.args.get('priority')
        if priority:
            query = query.filter_by(priority=priority)

        category = request.args.get('category')
        if category:
            query = query.filter_by(category=category)

        completed = request.args.get('completed')
        if completed is not None:
            if completed.lower() == 'true':
                query = query.filter_by(completed=True)
            elif completed.lower() == 'false':
                query = query.filter_by(completed=False)

        search = request.args.get('search')
        if search:
            pattern = f"%{search}%"
            query = query.filter(Task.title.ilike(pattern) | Task.description.ilike(pattern))

        if request.args.get('sort_by', 'created_at') == 'due_date':
            query = query.order_by(Task.due_date.asc().nullslast())
        else:
            query = query.order_by(Task.created_at.desc())

        return jsonify([task.to_dict() for task in query.all()]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@tasks.route('/tasks', methods=['POST'])
@jwt_required()
def create_task():
    """Create a task. Only the title is required; unknown priorities and statuses
    fall back to the defaults instead of being refused."""
    try:
        data = request.get_json() or {}

        title = data.get('title', '').strip()
        if not title:
            return jsonify({'error': 'Task title is required'}), 400

        due_date = None
        if data.get('due_date'):
            try:
                due_date = parse_due_date(data.get('due_date'))
            except (ValueError, TypeError):
                return jsonify({'error': BAD_DUE_DATE}), 400

        priority = data.get('priority', 'medium').lower()
        if priority not in PRIORITIES:
            priority = 'medium'

        category = data.get('category', 'General').strip() or 'General'

        status = data.get('status', 'todo').lower() if data.get('status') else 'todo'
        if status not in STATUSES:
            status = 'todo'

        # "done" and completed=True mean the same thing; either one sets both.
        completed = bool(data.get('completed', False))
        if status == 'done':
            completed = True
        elif completed:
            status = 'done'

        task = Task(
            title=title,
            description=data.get('description', ''),
            completed=completed,
            status=status,
            priority=priority,
            category=category,
            subtasks=clean_subtasks(data.get('subtasks', [])),
            completed_at=datetime.now(timezone.utc) if completed else None,
            due_date=due_date,
            user_id=current_user_id(),
        )
        db.session.add(task)
        db.session.commit()

        return jsonify({'message': 'Task created successfully', 'task': task.to_dict()}), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@tasks.route('/tasks/<int:task_id>', methods=['PUT'])
@jwt_required()
def update_task(task_id):
    """Change any of a task's fields; fields not sent are left alone. Invalid
    values for title, priority, category and status are ignored."""
    try:
        task = find_own_task(task_id)
        if not task:
            return jsonify({'error': 'Task not found'}), 404

        data = request.get_json() or {}

        if 'title' in data:
            new_title = (data['title'] or '').strip()
            if new_title:
                task.title = new_title
        if 'description' in data:
            task.description = data['description']

        # Keep status and completed in step. A valid status wins; otherwise
        # completed decides (done, or back to todo).
        if 'status' in data and 'completed' in data:
            new_status = (data['status'] or '').lower().strip()
            if new_status in STATUSES:
                task.status = new_status
                task.completed = (new_status == 'done')
            else:
                task.completed = bool(data['completed'])
                task.status = 'done' if task.completed else 'todo'
        elif 'status' in data:
            new_status = (data['status'] or '').lower().strip()
            if new_status in STATUSES:
                task.status = new_status
                task.completed = (new_status == 'done')
        elif 'completed' in data:
            task.completed = bool(data['completed'])
            if task.completed:
                task.status = 'done'
            elif task.status == 'done':
                task.status = 'todo'

        # completed_at records when the task was first finished (used by the stats page).
        if task.completed:
            if not getattr(task, 'completed_at', None):
                task.completed_at = datetime.now(timezone.utc)
        else:
            task.completed_at = None

        if 'priority' in data:
            new_prio = (data['priority'] or '').lower()
            if new_prio in PRIORITIES:
                task.priority = new_prio
        if 'category' in data:
            new_cat = (data['category'] or '').strip()
            if new_cat:
                task.category = new_cat
        if 'due_date' in data:
            if data['due_date']:
                try:
                    task.due_date = parse_due_date(data['due_date'])
                except (ValueError, TypeError):
                    return jsonify({'error': BAD_DUE_DATE}), 400
            else:
                task.due_date = None

        if 'subtasks' in data:
            task.subtasks = clean_subtasks(data['subtasks'])
            flag_modified(task, 'subtasks')

        task.updated_at = datetime.now(timezone.utc)
        db.session.commit()

        return jsonify({'message': 'Task updated successfully', 'task': task.to_dict()}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@tasks.route('/tasks/<int:task_id>', methods=['DELETE'])
@jwt_required()
def delete_task(task_id):
    """Delete a task (its subtasks go with it)."""
    try:
        task = find_own_task(task_id)
        if not task:
            return jsonify({'error': 'Task not found'}), 404

        db.session.delete(task)
        db.session.commit()
        return jsonify({'message': 'Task deleted successfully'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# --- Subtasks -----------------------------------------------------------------

@tasks.route('/tasks/<int:task_id>/subtasks', methods=['POST'])
@jwt_required()
def add_subtask(task_id):
    """Add one subtask to the end of a task's checklist."""
    try:
        task = find_own_task(task_id)
        if not task:
            return jsonify({'error': 'Task not found'}), 404

        data = request.get_json() or {}
        title = data.get('title', '').strip()
        if not title:
            return jsonify({'error': 'Subtask title is required'}), 400

        new_subtask = {
            'id': new_subtask_id(data.get('id')),
            'title': title,
            'completed': bool(data.get('completed', False)),
        }
        # to_dict() also copes with subtasks stored as a JSON string by old rows.
        subtasks = [dict(s) for s in task.to_dict().get('subtasks', [])]
        subtasks.append(new_subtask)
        save_subtasks(task, subtasks)

        return jsonify({
            'message': 'Subtask added successfully',
            'task': task.to_dict(),
            'subtask': new_subtask,
        }), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@tasks.route('/tasks/<int:task_id>/subtasks/<string:subtask_id>', methods=['PUT'])
@jwt_required()
def update_subtask(task_id, subtask_id):
    """Rename a subtask and/or tick it off."""
    try:
        task = find_own_task(task_id)
        if not task:
            return jsonify({'error': 'Task not found'}), 404

        data = request.get_json() or {}
        subtasks = [dict(s) for s in task.to_dict().get('subtasks', [])]
        subtask = next((s for s in subtasks if str(s.get('id')) == str(subtask_id)), None)
        if subtask is None:
            return jsonify({'error': 'Subtask not found'}), 404

        if 'title' in data:
            new_title = data['title'].strip() if isinstance(data['title'], str) else ''
            if not new_title:
                return jsonify({'error': 'Subtask title cannot be empty'}), 400
            subtask['title'] = new_title
        if 'completed' in data:
            subtask['completed'] = bool(data['completed'])

        save_subtasks(task, subtasks)
        return jsonify({'message': 'Subtask updated successfully', 'task': task.to_dict()}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@tasks.route('/tasks/<int:task_id>/subtasks/<string:subtask_id>', methods=['DELETE'])
@jwt_required()
def delete_subtask(task_id, subtask_id):
    """Remove one subtask from a task's checklist."""
    try:
        task = find_own_task(task_id)
        if not task:
            return jsonify({'error': 'Task not found'}), 404

        subtasks = [dict(s) for s in task.to_dict().get('subtasks', [])]
        remaining = [s for s in subtasks if str(s.get('id')) != str(subtask_id)]
        if len(remaining) == len(subtasks):
            return jsonify({'error': 'Subtask not found'}), 404

        save_subtasks(task, remaining)
        return jsonify({'message': 'Subtask deleted successfully', 'task': task.to_dict()}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
