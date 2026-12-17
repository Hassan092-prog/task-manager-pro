import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import DayHeader from '../components/DayHeader';
import { localDateKey, dueDateKey, toLocalInputValue, formatDueTime } from '../utils/dates';

const at = (h, m = 0) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

describe('date helpers', () => {
  it('reads UTC due dates in local time', () => {
    const local = new Date(2026, 11, 10, 18, 30);
    expect(dueDateKey(local.toISOString())).toBe(localDateKey(local));
    expect(toLocalInputValue(local.toISOString())).toBe(`${localDateKey(local)}T18:30`);
    expect(toLocalInputValue(null)).toBe('');
    expect(dueDateKey(null)).toBeNull();
  });

  it('leaves out the time for dates set to midnight', () => {
    expect(formatDueTime(new Date(2026, 11, 10, 0, 0))).toBe('');
    expect(formatDueTime(new Date(2026, 11, 10, 14, 0))).not.toBe('');
  });
});

describe('DayHeader', () => {
  afterEach(() => vi.useRealTimers());

  it('shows a plain heading on other views', () => {
    render(<DayHeader title="Inbox" subtitle="3 open tasks" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByText('3 open tasks')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows the date, progress and the day line on Today', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 10, 12, 0));
    const tasks = [
      { id: 1, title: 'Gym', due_date: at(8), completed: true },
      { id: 2, title: 'Report', due_date: at(10), completed: false },
      { id: 3, title: 'Call', due_date: at(17), completed: false },
      { id: 4, title: 'Tomorrow thing', due_date: new Date(2026, 11, 11, 9).toISOString(), completed: false },
    ];
    const { container } = render(<DayHeader title="Today" isToday tasks={tasks} />);

    const weekday = new Date(2026, 11, 10).toLocaleDateString(undefined, { weekday: 'long' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`Today, ${weekday} 10`);
    expect(screen.getByText(/1 of 3 done/)).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName(/3 due today: 1 done, 1 past their time/);
    expect(container.querySelectorAll('.dayline-mark')).toHaveLength(3);
    expect(container.querySelector('.dayline-mark.is-done')).not.toBeNull();
    expect(container.querySelector('.dayline-mark.is-late')).not.toBeNull();
    expect(container.querySelector('.dayline-mark.is-ahead')).not.toBeNull();
  });

  it('says so when nothing is due today', () => {
    render(<DayHeader title="Today" isToday tasks={[]} />);
    expect(screen.getByText(/nothing due yet/)).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleName(/Nothing is due today/);
  });
});
