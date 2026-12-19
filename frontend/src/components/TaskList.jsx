import React, { useState } from 'react';
import {
  DndContext,
  useDraggable,
  useDroppable,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import TaskItem from './TaskItem';
import { describeDue } from '../utils/dates';
import { STATUSES, statusOf } from '../utils/tasks';
import { IconClock, IconTrash, IconEdit, IconListTodo } from './Icons';

/** A task on the board, also drawn under the pointer while it is dragged (isOverlay). */
export const BoardTaskCard = ({
  task,
  onUpdateTask,
  onDeleteTask,
  isOverlay = false,
  isDragging = false,
  isEditing: externalIsEditing,
  setIsEditing: externalSetIsEditing
}) => {
  // DraggableBoardTaskCard owns the editing state so it can stop dragging meanwhile
  const [internalIsEditing, setInternalIsEditing] = useState(false);
  const isEditing = externalIsEditing !== undefined ? externalIsEditing : internalIsEditing;
  const setIsEditing = externalSetIsEditing || setInternalIsEditing;
  const [isExpanded, setIsExpanded] = useState(false);

  const [editTitle, setEditTitle] = useState(task.title);
  const [editPriority, setEditPriority] = useState(task.priority || 'medium');
  const [editStatus, setEditStatus] = useState(
    task.completed ? 'done' : (task.status || 'todo')
  );

  const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
  const completedSubtasks = subtasks.filter(s => s.completed).length;
  const totalSubtasks = subtasks.length;

  const due = describeDue(task.due_date, task.completed || task.status === 'done');

  const startEditing = () => {
    setEditTitle(task.title);
    setEditPriority(task.priority || 'medium');
    setEditStatus(task.completed ? 'done' : (task.status || 'todo'));
    setIsEditing(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    onUpdateTask(task.id, {
      title: editTitle.trim(),
      priority: editPriority,
      status: editStatus,
      completed: editStatus === 'done'
    });
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <form onSubmit={handleSave} className="board-task-card" style={{ gap: '0.4rem', cursor: 'default' }}>
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="task-edit-input"
          autoFocus
          required
        />
        <div className="task-edit-controls">
          <select
            value={editStatus}
            onChange={(e) => setEditStatus(e.target.value)}
            className="selector-select"
            aria-label="Task Status"
          >
            <option value="todo">To do</option>
            <option value="in_progress">In progress</option>
            <option value="done">Done</option>
          </select>
          <select
            value={editPriority}
            onChange={(e) => setEditPriority(e.target.value)}
            className="selector-select"
            aria-label="Task Priority"
          >
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button type="button" onClick={() => setIsEditing(false)} className="btn-xs-action">
            Cancel
          </button>
          <button type="submit" className="btn-xs-action primary">
            Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      className={`board-task-card ${task.completed || task.status === 'done' ? 'is-done' : ''} ${isOverlay ? 'is-overlay' : ''} ${isDragging ? 'is-dragging' : ''}`}
    >
      <div className="board-task-top">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const nextCompleted = !task.completed;
            onUpdateTask(task.id, {
              completed: nextCompleted,
              status: nextCompleted ? 'done' : 'todo'
            });
          }}
          className={`task-check-circle ${task.completed || task.status === 'done' ? 'checked' : ''}`}
          aria-label="Toggle completed"
        >
          {(task.completed || task.status === 'done') && (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          )}
        </button>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1, minWidth: 0 }}>
          <span className="board-task-title">{task.title}</span>
          {task.description && (
            <span className="board-task-desc">{task.description}</span>
          )}
        </div>
      </div>

      <div className="board-task-bottom">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          {totalSubtasks > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsExpanded(prev => !prev);
              }}
              className={`subtask-mini-badge ${completedSubtasks === totalSubtasks ? 'all-done' : ''}`}
              title={`${completedSubtasks} of ${totalSubtasks} subtasks completed (click to toggle checklist)`}
              aria-label={`Toggle checklist for ${task.title}`}
              style={{ cursor: 'pointer', background: 'transparent' }}
            >
              <IconListTodo size={11} />
              <span>{completedSubtasks}/{totalSubtasks}</span>
            </button>
          )}
          {task.category && task.category !== 'General' && (
            <span className="tag-badge">{task.category}</span>
          )}
          {due && (
            <span className={due.className}>
              <IconClock size={11} />
              {due.text}
            </span>
          )}
          <span className={`prio-dot-indicator prio-dot-${task.priority || 'medium'}`} />
        </div>
        <div className="board-task-actions">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              startEditing();
            }}
            className="btn-icon-subtle btn-action-edit"
            title="Edit task"
            aria-label="Edit task"
          >
            <IconEdit size={13} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteTask(task.id);
            }}
            className="btn-icon-subtle btn-action-delete"
            title="Delete task"
            aria-label="Delete task"
          >
            <IconTrash size={13} />
          </button>
        </div>
      </div>

      {isExpanded && !isEditing && totalSubtasks > 0 && (
        <div
          className="subtasks-container"
          style={{ padding: '0.35rem 0.4rem 0.45rem', marginTop: '0.25rem' }}
          onClick={(e) => e.stopPropagation()}
        >
          {subtasks.map(st => (
            <div key={st.id} className={`subtask-item ${st.completed ? 'is-completed' : ''}`}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const nextSubtasks = subtasks.map(s =>
                    s.id === st.id ? { ...s, completed: !s.completed } : s
                  );
                  onUpdateTask(task.id, { subtasks: nextSubtasks });
                }}
                className={`subtask-checkbox ${st.completed ? 'checked' : ''}`}
                aria-label={st.completed ? `Mark subtask ${st.title} incomplete` : `Mark subtask ${st.title} complete`}
              >
                {st.completed && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
              <span className="subtask-title" style={{ fontSize: '0.74rem' }}>{st.title}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/** Makes a card draggable, except while it is being edited. */
const DraggableBoardTaskCard = ({ task, onUpdateTask, onDeleteTask }) => {
  const [isEditing, setIsEditing] = useState(false);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: String(task.id),
    data: { task },
    disabled: isEditing
  });

  const style = {
    transform: transform ? CSS.Translate.toString(transform) : undefined,
    opacity: isDragging ? 0.35 : 1,
    touchAction: isEditing ? 'auto' : 'none'
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(isEditing ? {} : { ...attributes, ...listeners })}
    >
      <BoardTaskCard
        task={task}
        onUpdateTask={onUpdateTask}
        onDeleteTask={onDeleteTask}
        isDragging={isDragging}
        isEditing={isEditing}
        setIsEditing={setIsEditing}
      />
    </div>
  );
};

/** One status column; the whole column accepts drops. */
const BoardColumn = ({ col, onUpdateTask, onDeleteTask }) => {
  const { setNodeRef, isOver } = useDroppable({
    id: col.id
  });

  return (
    <div
      ref={setNodeRef}
      className={`board-column ${isOver ? 'is-over' : ''}`}
      data-testid={`board-col-${col.id}`}
    >
      <div className="board-col-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <span className={`board-col-status-dot status-dot-${col.id}`} />
          <span>{col.title}</span>
        </div>
        <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{col.count}</span>
      </div>
      <div className="board-col-tasks">
        {col.items.length === 0 ? (
          <div className="board-col-empty">
            {col.emptyText}
          </div>
        ) : (
          col.items.map(task => (
            <DraggableBoardTaskCard
              key={task.id}
              task={task}
              onUpdateTask={onUpdateTask}
              onDeleteTask={onDeleteTask}
            />
          ))
        )}
      </div>
    </div>
  );
};

/** The tasks as a plain list or as a board with three columns. */
const TaskList = ({ tasks, onUpdateTask, onDeleteTask, viewMode = 'list', activeNav = 'inbox' }) => {
  const [activeTask, setActiveTask] = useState(null);

  // A small movement (mouse) or a short press (touch) starts a drag, so clicks still work
  const pointerSensor = useSensor(PointerSensor, {
    activationConstraint: {
      distance: 5
    }
  });

  const touchSensor = useSensor(TouchSensor, {
    activationConstraint: {
      delay: 150,
      tolerance: 5
    }
  });

  const sensors = useSensors(pointerSensor, touchSensor);

  // The column under the pointer wins; otherwise the one the card overlaps most
  const customCollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return rectIntersection(args);
  };

  const handleDragStart = (event) => {
    const { active } = event;
    const task = tasks.find(t => String(t.id) === String(active.id));
    setActiveTask(task || null);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveTask(null);
    if (!over) return;

    // Dropped on a column, or on a card: then that card's column
    let targetStatus = over.id;
    if (!STATUSES.includes(targetStatus)) {
      const overTask = tasks.find(t => String(t.id) === String(over.id));
      if (!overTask) return;
      targetStatus = statusOf(overTask);
    }

    const draggedTask = tasks.find(t => String(t.id) === String(active.id));
    if (!draggedTask || statusOf(draggedTask) === targetStatus) return;

    onUpdateTask(draggedTask.id, { status: targetStatus, completed: targetStatus === 'done' });
  };

  const handleDragCancel = () => {
    setActiveTask(null);
  };

  if (tasks.length === 0) {
    const emptyText = {
      inbox: 'Nothing in your inbox.',
      today: 'Nothing due today.',
      upcoming: 'Nothing scheduled.',
      completed: 'Nothing finished yet.',
      board: 'No tasks yet.'
    }[activeNav] || 'No matching tasks.';

    return <p className="quiet-empty-state">{emptyText}</p>;
  }

  if (viewMode === 'board') {
    const inColumn = (status) => tasks.filter(t => statusOf(t) === status);
    const todoTasks = inColumn('todo');
    const inProgressTasks = inColumn('in_progress');
    const doneTasks = inColumn('done');

    const columns = [
      { id: 'todo', title: 'To do', count: todoTasks.length, items: todoTasks, emptyText: 'No tasks to do' },
      { id: 'in_progress', title: 'In progress', count: inProgressTasks.length, items: inProgressTasks, emptyText: 'No tasks in progress' },
      { id: 'done', title: 'Done', count: doneTasks.length, items: doneTasks, emptyText: 'No completed tasks' }
    ];

    return (
      <DndContext
        sensors={sensors}
        collisionDetection={customCollisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="board-columns">
          {columns.map(col => (
            <BoardColumn
              key={col.id}
              col={col}
              onUpdateTask={onUpdateTask}
              onDeleteTask={onDeleteTask}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {activeTask ? (
            <BoardTaskCard
              task={activeTask}
              onUpdateTask={onUpdateTask}
              onDeleteTask={onDeleteTask}
              isOverlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    );
  }

  return (
    <div className="tasks-group">
      {tasks.map(task => (
        <TaskItem
          key={task.id}
          task={task}
          onUpdate={onUpdateTask}
          onDelete={onDeleteTask}
        />
      ))}
      <div className="tasks-group-footer">
        <span>{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span>
      </div>
    </div>
  );
};

export default TaskList;
