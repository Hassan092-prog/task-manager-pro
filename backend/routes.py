from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import db, Task, User
from sqlalchemy.orm.attributes import flag_modified
from datetime import datetime, timezone
import uuid

tasks = Blueprint('tasks', __name__)


def parse_due_date(raw):
    """ISO 8601 string -> naive UTC datetime (how dates are stored). A string without an
    offset is taken as UTC. Raises ValueError or TypeError on bad input."""
    value = datetime.fromisoformat(str(raw).replace('Z', '+00:00'))
    if value.tzinfo is not None:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    return value

@tasks.route('/tasks', methods=['GET'])
@jwt_required()
def get_tasks():
    try:
        current_user_id = int(get_jwt_identity())
        query = Task.query.filter_by(user_id=current_user_id)
        
        # Filters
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
            search_pattern = f"%{search}%"
            query = query.filter(Task.title.ilike(search_pattern) | Task.description.ilike(search_pattern))
            
        sort_by = request.args.get('sort_by', 'created_at')
        if sort_by == 'due_date':
            query = query.order_by(Task.due_date.asc().nullslast())
        else:
            query = query.order_by(Task.created_at.desc())
            
        user_tasks = query.all()
        return jsonify([task.to_dict() for task in user_tasks]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@tasks.route('/tasks', methods=['POST'])
@jwt_required()
def create_task():
    try:
        current_user_id = int(get_jwt_identity())
        data = request.get_json() or {}
        
        title = data.get('title', '').strip()
        if not title:
            return jsonify({'error': 'Task title is required'}), 400
        
        # Parse due_date if provided
        due_date = None
        if data.get('due_date'):
            try:
                due_date = parse_due_date(data.get('due_date'))
            except (ValueError, TypeError):
                return jsonify({'error': 'Invalid due date format. Expected ISO 8601 string'}), 400
        
        priority = data.get('priority', 'medium').lower()
        if priority not in ['low', 'medium', 'high', 'urgent']:
            priority = 'medium'
            
        category = data.get('category', 'General').strip() or 'General'
        
        status = data.get('status', 'todo').lower() if data.get('status') else 'todo'
        if status not in ['todo', 'in_progress', 'done']:
            status = 'todo'
            
        completed = bool(data.get('completed', False))
        if status == 'done':
            completed = True
        elif completed:
            status = 'done'

        # Clean & validate subtasks
        raw_subtasks = data.get('subtasks', [])
        clean_subtasks = []
        if isinstance(raw_subtasks, list):
            for s in raw_subtasks:
                if isinstance(s, dict) and s.get('title', '').strip():
                    sid = str(s.get('id')).strip() if s.get('id') else ''
                    clean_subtasks.append({
                        'id': sid if sid else uuid.uuid4().hex[:8],
                        'title': s['title'].strip(),
                        'completed': bool(s.get('completed', False))
                    })
        
        completed_at = datetime.now(timezone.utc) if completed else None

        task = Task(
            title=title,
            description=data.get('description', ''),
            completed=completed,
            status=status,
            priority=priority,
            category=category,
            subtasks=clean_subtasks,
            completed_at=completed_at,
            due_date=due_date,
            user_id=current_user_id
        )
        
        db.session.add(task)
        db.session.commit()
        
        return jsonify({'message': 'Task created successfully', 'task': task.to_dict()}), 201
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@tasks.route('/tasks/<int:task_id>', methods=['PUT'])
@jwt_required()
def update_task(task_id):
    try:
        current_user_id = int(get_jwt_identity())
        task = Task.query.filter_by(id=task_id, user_id=current_user_id).first()
        
        if not task:
            return jsonify({'error': 'Task not found'}), 404
        
        data = request.get_json() or {}
        
        if 'title' in data:
            new_title = (data['title'] or '').strip()
            if new_title:
                task.title = new_title
        if 'description' in data:
            task.description = data['description']
            
        # Dual-sync status & completed with strict reconciliation
        if 'status' in data and 'completed' in data:
            new_status = (data['status'] or '').lower().strip()
            if new_status in ['todo', 'in_progress', 'done']:
                task.status = new_status
                task.completed = (new_status == 'done')
            else:
                task.completed = bool(data['completed'])
                task.status = 'done' if task.completed else 'todo'
        elif 'status' in data:
            new_status = (data['status'] or '').lower().strip()
            if new_status in ['todo', 'in_progress', 'done']:
                task.status = new_status
                task.completed = (new_status == 'done')
        elif 'completed' in data:
            is_comp = bool(data['completed'])
            task.completed = is_comp
            if is_comp:
                task.status = 'done'
            elif task.status == 'done':
                task.status = 'todo'

        # Manage completed_at lifecycle
        if task.completed:
            if not getattr(task, 'completed_at', None):
                task.completed_at = datetime.now(timezone.utc)
        else:
            task.completed_at = None

        if 'priority' in data:
            new_prio = (data['priority'] or '').lower()
            if new_prio in ['low', 'medium', 'high', 'urgent']:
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
                    return jsonify({'error': 'Invalid due date format. Expected ISO 8601 string'}), 400
            else:
                task.due_date = None

        if 'subtasks' in data:
            raw_subtasks = data['subtasks']
            clean_subtasks = []
            if isinstance(raw_subtasks, list):
                for s in raw_subtasks:
                    if isinstance(s, dict) and s.get('title', '').strip():
                        sid = str(s.get('id')).strip() if s.get('id') else ''
                        clean_subtasks.append({
                            'id': sid if sid else uuid.uuid4().hex[:8],
                            'title': s['title'].strip(),
                            'completed': bool(s.get('completed', False))
                        })
            task.subtasks = clean_subtasks
            flag_modified(task, 'subtasks')

        task.updated_at = datetime.now(timezone.utc)
        
        db.session.commit()
        
        return jsonify({'message': 'Task updated successfully', 'task': task.to_dict()}), 200
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@tasks.route('/tasks/<int:task_id>', methods=['DELETE'])
@jwt_required()
def delete_task(task_id):
    try:
        current_user_id = int(get_jwt_identity())
        task = Task.query.filter_by(id=task_id, user_id=current_user_id).first()
        
        if not task:
            return jsonify({'error': 'Task not found'}), 404
        
        db.session.delete(task)
        db.session.commit()
        
        return jsonify({'message': 'Task deleted successfully'}), 200
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# Dedicated Subtask REST Endpoints
@tasks.route('/tasks/<int:task_id>/subtasks', methods=['POST'])
@jwt_required()
def add_subtask(task_id):
    try:
        current_user_id = int(get_jwt_identity())
        task = Task.query.filter_by(id=task_id, user_id=current_user_id).first()
        if not task:
            return jsonify({'error': 'Task not found'}), 404
        
        data = request.get_json() or {}
        title = data.get('title', '').strip()
        if not title:
            return jsonify({'error': 'Subtask title is required'}), 400
        
        sid = str(data.get('id')).strip() if data.get('id') else ''
        current_subtasks = [dict(s) for s in task.to_dict().get('subtasks', [])]
        new_subtask = {
            'id': sid if sid else uuid.uuid4().hex[:8],
            'title': title,
            'completed': bool(data.get('completed', False))
        }
        current_subtasks.append(new_subtask)
        task.subtasks = current_subtasks
        flag_modified(task, 'subtasks')
        task.updated_at = datetime.now(timezone.utc)
        
        db.session.commit()
        return jsonify({
            'message': 'Subtask added successfully',
            'task': task.to_dict(),
            'subtask': new_subtask
        }), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@tasks.route('/tasks/<int:task_id>/subtasks/<string:subtask_id>', methods=['PUT'])
@jwt_required()
def update_subtask(task_id, subtask_id):
    try:
        current_user_id = int(get_jwt_identity())
        task = Task.query.filter_by(id=task_id, user_id=current_user_id).first()
        if not task:
            return jsonify({'error': 'Task not found'}), 404
        
        data = request.get_json() or {}
        current_subtasks = [dict(s) for s in task.to_dict().get('subtasks', [])]
        found = False
        
        for s in current_subtasks:
            if str(s.get('id')) == str(subtask_id):
                if 'title' in data:
                    new_title = data['title'].strip() if isinstance(data['title'], str) else ''
                    if not new_title:
                        return jsonify({'error': 'Subtask title cannot be empty'}), 400
                    s['title'] = new_title
                if 'completed' in data:
                    s['completed'] = bool(data['completed'])
                found = True
                break
        
        if not found:
            return jsonify({'error': 'Subtask not found'}), 404
            
        task.subtasks = current_subtasks
        flag_modified(task, 'subtasks')
        task.updated_at = datetime.now(timezone.utc)
        db.session.commit()
        return jsonify({
            'message': 'Subtask updated successfully',
            'task': task.to_dict()
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@tasks.route('/tasks/<int:task_id>/subtasks/<string:subtask_id>', methods=['DELETE'])
@jwt_required()
def delete_subtask(task_id, subtask_id):
    try:
        current_user_id = int(get_jwt_identity())
        task = Task.query.filter_by(id=task_id, user_id=current_user_id).first()
        if not task:
            return jsonify({'error': 'Task not found'}), 404
        
        current_subtasks = [dict(s) for s in task.to_dict().get('subtasks', [])]
        next_subtasks = [s for s in current_subtasks if str(s.get('id')) != str(subtask_id)]
        
        if len(next_subtasks) == len(current_subtasks):
            return jsonify({'error': 'Subtask not found'}), 404
            
        task.subtasks = next_subtasks
        flag_modified(task, 'subtasks')
        task.updated_at = datetime.now(timezone.utc)
        db.session.commit()
        return jsonify({
            'message': 'Subtask deleted successfully',
            'task': task.to_dict()
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
