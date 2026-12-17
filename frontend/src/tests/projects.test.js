import { describe, it, expect } from 'vitest';
import { listProjects, projectColor, isProject } from '../utils/projects';

describe('projects from your own tasks', () => {
  it('lists only categories that are used, skipping "General"', () => {
    const tasks = [
      { category: 'Uni', completed: false },
      { category: 'General', completed: false },
      { category: '', completed: false },
      { category: 'Gym', completed: true, status: 'done' },
      { category: 'uni', completed: false },
    ];
    expect(listProjects(tasks).map(({ name, open }) => ({ name, open }))).toEqual([
      { name: 'Gym', open: 0 },
      { name: 'Uni', open: 2 },
    ]);
  });

  it('shows nothing for a new account', () => {
    expect(listProjects([])).toEqual([]);
  });

  it('never gives two listed projects the same colour', () => {
    const tasks = ['Uni', 'Side project', 'Home', 'Gym', 'Groceries'].map(category => ({ category }));
    const colors = listProjects(tasks).map(p => p.color);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it('gives each name a steady colour', () => {
    expect(projectColor('Work')).toBe('#3048e0');
    expect(projectColor('Groceries')).toBe(projectColor('groceries'));
  });

  it('treats blank and General as no project', () => {
    expect(isProject('General')).toBe(false);
    expect(isProject('  ')).toBe(false);
    expect(isProject('Uni')).toBe(true);
  });
});
