import React, { useState, useEffect, useMemo } from 'react';
import { IconX } from './Icons';
import { dueDateKey } from '../utils/dates';
import { listProjects } from '../utils/projects';

const DailyCompanion = ({ 
  tasks = [], 
  selectedDateFilter = null, 
  onSelectDate = () => {},
  onClearDateFilter = () => {},
  onClose = () => {}
}) => {
  // Scratchpad state persisted in localStorage
  const [scratchpad, setScratchpad] = useState(() => {
    return localStorage.getItem('tm_scratchpad') || '';
  });

  useEffect(() => {
    localStorage.setItem('tm_scratchpad', scratchpad);
  }, [scratchpad]);

  // Timezone-safe local date string helper (YYYY-MM-DD)
  const formatLocalDate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Compute 7-day week strip (Monday through Sunday of current week)
  const weekDays = useMemo(() => {
    const now = new Date();
    const currentDay = now.getDay(); // 0 is Sunday, 1 is Monday...
    // Adjust to Monday as start of week (0 = Monday, 6 = Sunday)
    const distanceToMonday = (currentDay + 6) % 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - distanceToMonday);
    monday.setHours(0, 0, 0, 0);

    const days = [];
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const isToday = d.toDateString() === now.toDateString();
      const dateStr = formatLocalDate(d);

      // Count tasks for this day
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
      {/* Mobile/Tablet Drawer Header (Hidden on Wide Desktop >= 1140px) */}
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

      {/* 2. Interactive Week Strip */}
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

      {/* 3. Projects you've used, with open-task counts */}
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

      {/* 4. Fleeting Daily Scratchpad */}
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
