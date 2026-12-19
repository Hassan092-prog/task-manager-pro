// Small helpers shared by the list, the board and the new-task dialog.

/** Board columns, which are also the values of task.status. */
export const STATUSES = ['todo', 'in_progress', 'done'];

/** The column a task belongs in. A completed task is always done. */
export const statusOf = (task) => {
  if (task.completed || task.status === 'done') return 'done';
  return task.status === 'in_progress' ? 'in_progress' : 'todo';
};

/** A new checklist item. The id is made here so it also works offline; randomUUID is
 *  missing on plain http pages, hence the fallback. */
export const createSubtask = (title) => ({
  id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'sub_' + Date.now(),
  title: title.trim(),
  completed: false
});
