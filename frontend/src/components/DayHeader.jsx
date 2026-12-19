import React, { useEffect, useMemo, useState } from 'react';

// The day line runs from 6 am to midnight.
const DAY_START_HOUR = 6;
const DAY_HOURS = 18;

/** Where a time sits on the line, 0 to 1 (times before 6 am sit at the start). */
const positionFor = (date) => {
  const hours = date.getHours() + date.getMinutes() / 60;
  const pos = (hours - DAY_START_HOUR) / DAY_HOURS;
  return Math.min(1, Math.max(0, pos));
};

const formatTime = (date) =>
  date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** The current time, refreshed every minute so the line keeps moving. */
const useNow = (intervalMs = 60000) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
};

const todaysTasks = (tasks, now = new Date()) => {
  const todayStr = now.toDateString();
  return tasks.filter(t => t.due_date && new Date(t.due_date).toDateString() === todayStr);
};

/** Today as a line: a marker for now, and a mark per due task (done, ahead or late). */
const DayLine = ({ tasks, now }) => {
  const nowPos = positionFor(now);
  const marks = tasks
    .map(t => {
      const due = new Date(t.due_date);
      const done = Boolean(t.completed || t.status === 'done');
      const state = done ? 'done' : (due < now ? 'late' : 'ahead');
      return { id: t.id, title: t.title, due, done, state, pos: positionFor(due) };
    })
    .sort((a, b) => a.pos - b.pos);

  const doneCount = marks.filter(m => m.done).length;
  const lateCount = marks.filter(m => m.state === 'late').length;
  const summary = marks.length === 0
    ? 'Nothing is due today.'
    : `${marks.length} due today: ${doneCount} done${lateCount ? `, ${lateCount} past their time` : ''}.`;

  // Labels too close to the "now" marker are left out so they don't overlap
  const hourLabels = [
    { pos: 0, text: '6 am' },
    { pos: 1 / 3, text: 'noon' },
    { pos: 2 / 3, text: '6 pm' },
    { pos: 1, text: 'midnight' },
  ].filter(l => Math.abs(l.pos - nowPos) > 0.07);

  return (
    <div className="dayline" role="img" aria-label={`Your day from 6 am to midnight. ${summary}`}>
      <div className="dayline-track" aria-hidden="true">
        <div className="dayline-elapsed" style={{ width: `${nowPos * 100}%` }} />
        <div className="dayline-now" style={{ left: `${nowPos * 100}%` }} />
        {marks.map(m => (
          <span
            key={m.id}
            className={`dayline-mark is-${m.state}`}
            style={{ left: `${m.pos * 100}%` }}
            title={`${m.title}, ${formatTime(m.due)}${m.done ? ', done' : ''}`}
          />
        ))}
      </div>
      <div className="dayline-labels" aria-hidden="true">
        {hourLabels.map(l => (
          <span
            key={l.text}
            className={`dayline-label${l.pos === 0 ? ' is-start' : ''}${l.pos === 1 ? ' is-end' : ''}`}
            style={{ left: `${l.pos * 100}%` }}
          >
            {l.text}
          </span>
        ))}
        <span className="dayline-label is-now" style={{ left: `${nowPos * 100}%` }}>now</span>
      </div>
    </div>
  );
};

/**
 * Page heading. On Today it becomes the day sheet: the date, how much is done, and the day line.
 */
const DayHeader = ({ title, subtitle, isToday, tasks = [], children }) => {
  const now = useNow();
  const dueToday = useMemo(() => todaysTasks(tasks, now), [tasks, now]);

  if (!isToday) {
    return (
      <header className="day-header">
        <div className="day-header-row">
          <h1 className="view-heading">{title}</h1>
          {subtitle && <p className="day-header-sub">{subtitle}</p>}
          {children}
        </div>
      </header>
    );
  }

  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });
  const month = now.toLocaleDateString(undefined, { month: 'long' });
  const doneCount = dueToday.filter(t => t.completed || t.status === 'done').length;
  let progress;
  if (dueToday.length === 0) progress = 'nothing due yet';
  else if (doneCount === dueToday.length) progress = `all ${dueToday.length} done`;
  else progress = `${doneCount} of ${dueToday.length} done`;

  return (
    <header className="day-header is-today">
      <div className="day-header-row">
        <h1 className="view-heading">
          <span className="sr-only">Today, </span>
          {weekday} {now.getDate()}
        </h1>
        <p className="day-header-sub">{month}, {progress}</p>
        {children}
      </div>
      <DayLine tasks={dueToday} now={now} />
    </header>
  );
};

export default DayHeader;
