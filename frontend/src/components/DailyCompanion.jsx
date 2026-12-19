import React, { useState, useEffect, useMemo } from 'react';
import { IconX } from './Icons';
import { dueDateKey, localDateKey } from '../utils/dates';
import { listProjects } from '../utils/projects';

/**
 * The "Your week" side panel (a drawer on smaller screens): this week's days with their
 * tasks, the projects in use, and a small notes box kept in this browser only.
 */
const DailyCompanion = ({
  tasks = [],
  selectedDateFilter = null,
  onSelectDate = () => {},
  onClearDateFilter = () => {},
  onClose = () => {}
}) => {
  // Notes live in localStorage, not on the server; signing out clears them
  const [scratchpad, setScratchpad] = useState(() => {
    return localStorage.getItem('tm_scratchpad') || '';
  });

  useEffect(() => {
    localStorage.setItem('tm_scratchpad', scratchpad);
  }, [scratchpad]);

  // This week, Monday to Sunday, with each day's task counts
  const weekDays = useMemo(() => {
    const now = new Date();
    const distanceToMonday = (now.getDay() + 6) % 7; // getDay() counts from Sunday
    const monday = new Date(now);
    monday.setDate(now.getDate() - distanceToMonday);
    monday.setHours(0, 0, 0, 0);

    const days = [];
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const isToday = d.toDateString() === now.toDateString();
      const dateStr = localDateKey(d);

      const dayTasks = tasks.filter(t => {
        if (!t.due_date) return false;
        return dueDateKey(t.due_date) === dateStr;
      });

      const pendingCount = dayTasks.filter(t => !t.completed).length;
      const completedCount = dayTasks.filter(t => t.completed).length;

      days.push({
        date: d,
        dayName: dayNames[i],
        dayNum: d.getDate(),
        dateStr,
        isToday,
        taskCount: dayTasks.length,
        pendingCount,
        completedCount
      });
    }

    return days;
  }, [tasks]);

  const projects = useMemo(() => listProjects(tasks), [tasks]);

  return (
    <aside className="daily-companion">
      {/* Drawer header: hidden on wide screens (1140px and up) */}
      <div className="companion-drawer-header">
        <span className="companion-drawer-title">Your week</span>
        <button
          type="button"
          onClick={onClose}
          className="btn-icon-subtle companion-drawer-close"
          aria-label="Close overview"
          title="Close overview"
        >
          <IconX size={15} />
        </button>
      </div>

      {/* Week strip: pick a day to filter the task list */}
      <div className="companion-card">
        <div className="companion-card-header">
          <div className="card-title-group">
            <span className="companion-card-title">This week</span>
          </div>
          {selectedDateFilter && (
            <button
              type="button"
              onClick={onClearDateFilter}
              className="btn-clear-date"
              title="Clear date filter"
            >
              Clear filter <IconX size={11} />
            </button>
          )}
        </div>

        <div className="week-strip-row">
          {weekDays.map(d => {
            const isSelected = selectedDateFilter === d.dateStr;
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => onSelectDate(isSelected ? null : d.dateStr)}
                className={`week-day-pill ${d.isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                title={`${d.dayName}, ${d.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} • ${d.taskCount} tasks`}
              >
                <span className="week-day-name">{d.dayName}</span>
                <span className="week-day-num">{d.dayNum}</span>
                <span className="week-day-dot-wrapper">
                  {d.pendingCount > 0 && <span className="day-dot pending" />}
                  {d.pendingCount === 0 && d.completedCount > 0 && <span className="day-dot done" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Projects in use, with open-task counts */}
      {projects.length > 0 && (
        <div className="companion-card">
          <div className="companion-card-header">
            <div className="card-title-group">
              <span className="companion-card-title">Projects</span>
            </div>
          </div>
          <ul className="projects-distribution-list">
            {projects.map(p => (
              <li key={p.name} className="project-dist-info">
                <span className="project-dist-dot" style={{ backgroundColor: p.color }} />
                <span className="project-dist-name">{p.name}</span>
                <span className="project-dist-count">{p.open}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Notes */}
      <div className="companion-card scratchpad-card">
        <div className="companion-card-header">
          <div className="card-title-group">
            <span className="companion-card-title">Notes</span>
          </div>
          {scratchpad.trim() && (
            <button
              type="button"
              onClick={() => setScratchpad('')}
              className="btn-clear-scratch"
              title="Clear notes"
            >
              Clear
            </button>
          )}
        </div>

        <textarea
          value={scratchpad}
          onChange={(e) => setScratchpad(e.target.value)}
          placeholder="Anything to remember"
          className="scratchpad-input"
          rows={3}
        />
      </div>

    </aside>
  );
};

export default DailyCompanion;
