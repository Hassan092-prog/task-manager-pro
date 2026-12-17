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
