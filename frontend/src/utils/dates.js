// Due dates travel as UTC ISO strings; everything shown or compared uses the device's local time.

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' for a Date, in local time. */
export const localDateKey = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Local 'YYYY-MM-DD' of a due date string, or null. */
export const dueDateKey = (iso) => (iso ? localDateKey(new Date(iso)) : null);

/** Value for an <input type="datetime-local"> from a due date string. */
export const toLocalInputValue = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${localDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** '2:00 PM' style time, or '' for a date with no time of day (midnight). */
export const formatDueTime = (date) =>
  date.getHours() === 0 && date.getMinutes() === 0
    ? ''
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Input value for the Today / Tomorrow buttons: 6 pm, that many days from now. */
export const presetDueDate = (daysAhead) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${localDateKey(d)}T18:00`;
};

/** How a due date reads on a task: {text, className}, or null without one. */
export const describeDue = (iso, completed) => {
  if (!iso) return null;
  const due = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isPast = due < now;
  const isToday = due.toDateString() === now.toDateString();
  const isTomorrow = due.toDateString() === tomorrow.toDateString();
  const day = due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  if (completed) return { text: day, className: 'date-indicator' };
  if (isPast && !isToday) return { text: `Overdue (${day})`, className: 'date-indicator overdue' };

  const time = formatDueTime(due);
  if (isToday) {
    return {
      text: time ? `Today, ${time}` : 'Today',
      className: `date-indicator ${isPast && time ? 'overdue' : 'today'}`,
    };
  }
  if (isTomorrow) return { text: time ? `Tomorrow, ${time}` : 'Tomorrow', className: 'date-indicator' };
  return { text: day, className: 'date-indicator' };
};
