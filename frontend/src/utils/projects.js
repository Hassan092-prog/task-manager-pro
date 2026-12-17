// Projects are not a fixed list: they are the categories found on the user's own tasks.
// "General" is the server's "no project" value, so it never shows as a project.

export const NO_PROJECT = 'General';

const KNOWN_COLORS = {
  work: '#3048e0',
  personal: '#16a37f',
  engineering: '#8b5cf6',
  design: '#d9730d',
};

const PALETTE = ['#16a37f', '#d9730d', '#c2417a', '#0e8fa8', '#8b5cf6', '#6b7a2a', '#a35a2a', '#d4a106'];

export function isProject(name) {
  const key = (name || '').trim().toLowerCase();
  return key !== '' && key !== NO_PROJECT.toLowerCase();
}

/** A steady colour per project name: the same name always gets the same colour. */
export function projectColor(name) {
  const key = (name || '').trim().toLowerCase();
  if (KNOWN_COLORS[key]) return KNOWN_COLORS[key];
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

/**
 * The projects used on these tasks, alphabetically, each with its open-task count.
 * Names that differ only in case count as one project (first spelling seen wins).
 */
export function listProjects(tasks = []) {
  const byKey = new Map();
  for (const task of tasks) {
    if (!isProject(task.category)) continue;
    const name = task.category.trim();
    const key = name.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, { name, color: projectColor(name), open: 0 });
    if (!(task.completed || task.status === 'done')) byKey.get(key).open += 1;
  }
  const list = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  // Two projects never share a colour: on a clash, take the next free one
  const used = new Set();
  for (const p of list) {
    if (used.has(p.color)) {
      const start = PALETTE.indexOf(p.color);
      for (let i = 1; i <= PALETTE.length; i++) {
        const next = PALETTE[(Math.max(start, 0) + i) % PALETTE.length];
        if (!used.has(next)) { p.color = next; break; }
      }
    }
    used.add(p.color);
  }
  return list;
}
