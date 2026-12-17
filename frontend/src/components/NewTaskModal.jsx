import React, { useState, useEffect, useRef } from 'react';
import { IconPlus, IconX } from './Icons';

const NewTaskModal = ({ 
  isOpen, 
  onClose, 
  onSubmit, 
  defaultCategory = 'General',
  projects = []
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('todo');
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [subtasks, setSubtasks] = useState([]);
  const [subtaskInput, setSubtaskInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Mobile Bottom Sheet Drag-to-Dismiss State
  const [dragY, setDragY] = useState(0);
  const dragStartYRef = useRef(0);
  const isDraggingSheetRef = useRef(false);

  const titleInputRef = useRef(null);

  // Sync default category when modal opens
  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setDescription('');
      setStatus('todo');
      setPriority('medium');
      setCategory(defaultCategory === 'General' ? '' : defaultCategory);
      setDueDate('');
      setSubtasks([]);
      setSubtaskInput('');
      setError('');
      setTimeout(() => {
        titleInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen, defaultCategory]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Preset Date Helpers
  const setDueDateToday = () => {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setDueDate(`${year}-${month}-${day}T18:00`);
  };

  const setDueDateTomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(18, 0, 0, 0);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setDueDate(`${year}-${month}-${day}T18:00`);
  };

  const handleAddSubtask = (e) => {
    if (e) e.preventDefault();
    if (!subtaskInput.trim()) return;
    setSubtasks(prev => [
      ...prev,
      {
        id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'sub_' + Date.now(),
        title: subtaskInput.trim(),
        completed: false
      }
    ]);
    setSubtaskInput('');
  };

  const handleRemoveSubtask = (id) => {
    setSubtasks(prev => prev.filter(s => s.id !== id));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please provide a task title');
      return;
    }

    setSubmitting(true);
    setError('');

    // Ensure any typed subtask in input that wasn't explicitly added is included
    let finalSubtasks = [...subtasks];
    if (subtaskInput.trim()) {
      finalSubtasks.push({
        id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'sub_' + Date.now(),
        title: subtaskInput.trim(),
        completed: false
      });
    }

    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        priority,
        category: category.trim() || 'General',
        status,
        completed: status === 'done',
        subtasks: finalSubtasks,
        due_date: dueDate ? new Date(dueDate).toISOString() : null
      });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to create task');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTouchStart = (e) => {
    dragStartYRef.current = e.touches[0].clientY;
    isDraggingSheetRef.current = true;
  };

  const handleTouchMove = (e) => {
    if (!isDraggingSheetRef.current) return;
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - dragStartYRef.current;
    if (deltaY > 0) {
      setDragY(deltaY);
    }
  };

  const handleTouchEnd = () => {
    if (!isDraggingSheetRef.current) return;
    isDraggingSheetRef.current = false;
    if (dragY > 75) {
      onClose();
    }
    setDragY(0);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div 
        className="modal-card" 
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        style={dragY > 0 ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
      >
        {/* Mobile Drag-to-Dismiss Handle */}
        <div 
          className="sheet-drag-handle-area"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          data-testid="sheet-drag-handle"
          aria-hidden="true"
        >
          <div className="sheet-drag-handle-pill" />
        </div>

        {/* Modal Header */}
        <div className="modal-header">
          <div className="modal-title-group">
            <div className="modal-icon-badge">
              <IconPlus size={16} />
            </div>
            <h2 id="modal-title" className="modal-title">New Task</h2>
          </div>
          <button 
            type="button" 
            onClick={onClose} 
            className="btn-icon-subtle modal-close-btn"
            aria-label="Close dialog"
            title="Close"
          >
            <IconX size={16} />
          </button>
        </div>

        {error && (
          <div className="auth-error-banner" style={{ margin: '0.75rem 1.25rem 0' }}>
            {error}
          </div>
        )}

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="modal-body">
            {/* Title */}
            <div className="modal-field">
              <label className="modal-field-label">Title</label>
              <input
                ref={titleInputRef}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs to be done?"
                className="modal-input"
                required
              />
            </div>

            {/* Description / Notes */}
            <div className="modal-field">
              <label className="modal-field-label">Notes (Optional)</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add checklist, context, or notes..."
                className="modal-textarea"
                rows={2}
              />
            </div>

            {/* Checklist / Subtasks Builder */}
            <div className="modal-field">
              <label className="modal-field-label">
                Checklist {subtasks.length > 0 && `(${subtasks.length})`}
              </label>
              {subtasks.length > 0 && (
                <div className="modal-subtasks-list">
                  {subtasks.map(s => (
                    <div key={s.id} className="modal-subtask-item">
                      <span className="modal-subtask-bullet">•</span>
                      <span className="modal-subtask-title">{s.title}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSubtask(s.id)}
                        className="btn-icon-subtle btn-remove-subtask"
                        title="Remove checklist item"
                        aria-label="Remove checklist item"
                      >
                        <IconX size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="modal-subtask-input-row">
                <input
                  type="text"
                  value={subtaskInput}
                  onChange={(e) => setSubtaskInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                  }}
                  placeholder="+ Add checklist item (press Enter)..."
                  className="modal-subtask-input"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  disabled={!subtaskInput.trim()}
                  className="btn-xs-action"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Status Selector */}
            <div className="modal-field">
              <label className="modal-field-label">
                Status
              </label>
              <div className="modal-chips-row">
                {[
                  { id: 'todo', label: 'To do' },
                  { id: 'in_progress', label: 'In progress' },
                  { id: 'done', label: 'Done' }
                ].map(s => (
                  <button
                    key={s.id}
                    type="button"
                    className={`modal-chip ${status === s.id ? 'active' : ''}`}
                    onClick={() => setStatus(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Priority Selector */}
            <div className="modal-field">
              <label className="modal-field-label">
                Priority
              </label>
              <div className="modal-chips-row">
                {[
                  { id: 'urgent', label: 'Urgent' },
                  { id: 'high', label: 'High' },
                  { id: 'medium', label: 'Medium' },
                  { id: 'low', label: 'Low' }
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className={`modal-chip ${priority === p.id ? 'active' : ''}`}
                    onClick={() => setPriority(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Project / Category Selector */}
            <div className="modal-field">
              <label className="modal-field-label" htmlFor="new-task-project">
                Project
              </label>
              <input
                id="new-task-project"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="None"
                maxLength={50}
                className="modal-text-input"
              />
              {projects.length > 0 && (
                <div className="modal-chips-row">
                  {projects.map(name => (
                    <button
                      key={name}
                      type="button"
                      className={`modal-chip ${category.trim().toLowerCase() === name.toLowerCase() ? 'active' : ''}`}
                      onClick={() => setCategory(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Due Date */}
            <div className="modal-field">
              <label className="modal-field-label">
                Due date
              </label>
              <div className="modal-date-picker-group">
                <div className="date-preset-buttons">
                  <button 
                    type="button" 
                    onClick={setDueDateToday}
                    className={`date-preset-btn ${dueDate && dueDate.includes('T18:00') ? 'active-preset' : ''}`}
                  >
                    Today
                  </button>
                  <button 
                    type="button" 
                    onClick={setDueDateTomorrow}
                    className="date-preset-btn"
                  >
                    Tomorrow
                  </button>
                  {dueDate && (
                    <button
                      type="button"
                      onClick={() => setDueDate('')}
                      className="date-preset-btn text-danger"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="datetime-local"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="modal-date-input"
                  title="Pick exact date and time"
                />
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="modal-footer">
            <button
              type="button"
              onClick={onClose}
              className="modal-btn-cancel"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="modal-btn-submit"
            >
              {submitting ? 'Creating...' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default NewTaskModal;
