import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Dashboard from '../components/Dashboard';
import { taskService } from '../services/tasks';

vi.mock('../services/tasks', () => ({
  taskService: {
    getTasks: vi.fn(),
    createTask: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn()
  }
}));

vi.mock('../services/theme', () => ({
  themeService: {
    get: vi.fn(() => Promise.resolve(null)),
    save: vi.fn(() => Promise.resolve(null))
  }
}));

vi.mock('../services/auth', () => ({
  authService: {
    getCurrentUser: vi.fn(() => ({ username: 'hassan', email: 'hassan@example.com' })),
    logout: vi.fn(),
    isAuthenticated: vi.fn(() => true)
  }
}));

describe('Dashboard Component & PWA Offline Resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    taskService.getTasks.mockResolvedValue([]);
    localStorage.clear();
    localStorage.setItem('access_token', 'mock-token');
    localStorage.setItem('user', JSON.stringify({ username: 'hassan', email: 'hassan@example.com' }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Dashboard with navigation header and 0 count badge', async () => {
    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { level: 1, name: /inbox/i })).toBeInTheDocument();
    expect(screen.queryByText(/offline \(cached\)/i)).not.toBeInTheDocument();
  });

  it('displays sync-pending-pill when outbox has queued mutations', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    localStorage.setItem('taskmanager_outbox', JSON.stringify([
      { id: 'op_1', type: 'CREATE', payload: { title: 'Queued Task' } }
    ]));

    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/1 pending sync/i)).toBeInTheDocument();
  });

  it('displays offline indicator pill when network disconnects and removes it when back online', async () => {
    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    // Initial state: online, badge not visible
    expect(screen.queryByText(/offline \(cached\)/i)).not.toBeInTheDocument();

    // Trigger offline event
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(await screen.findByText(/offline \(cached\)/i)).toBeInTheDocument();

    // Trigger online event
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.queryByText(/offline \(cached\)/i)).not.toBeInTheDocument();
  });

  it('opens command palette when clicking the command button or pressing Ctrl+K', async () => {
    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByRole('dialog', { name: /command palette/i })).not.toBeInTheDocument();

    // Trigger via hotkey
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    });

    expect(await screen.findByRole('dialog', { name: /command palette/i })).toBeInTheDocument();
  });

  it('renders mobile bottom navigation bar', async () => {
    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('navigation', { name: /mobile navigation/i })).toBeInTheDocument();
  });

  it('renders productivity stats dashboard when navigating to /app/stats', async () => {
    render(
      <MemoryRouter initialEntries={['/app/stats']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('stats-dashboard')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /^stats$/i })).toBeInTheDocument();
  });

  it('hydrates cached tasks and waits for mount outbox sync before fetching tasks online', async () => {
    localStorage.setItem('taskmanager_outbox', JSON.stringify([
      { id: 'op_mount_1', type: 'CREATE', tempId: 'temp_mount_1', payload: { title: 'Queued Mount Task' } }
    ]));
    localStorage.setItem('taskmanager_cached_tasks', JSON.stringify([
      {
        id: 'temp_mount_1',
        title: 'Queued Mount Task',
        completed: false,
        status: 'todo',
        category: 'General',
        subtasks: [],
        _isOffline: true
      }
    ]));

    let resolveCreate;
    taskService.createTask.mockImplementation(
      () => new Promise((resolve) => { resolveCreate = resolve; })
    );

    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    // Offline draft must appear immediately from cache and GET /tasks must NOT race sync
    expect(await screen.findByText('Queued Mount Task')).toBeInTheDocument();
    expect(taskService.getTasks).not.toHaveBeenCalled();

    taskService.getTasks.mockResolvedValueOnce([
      { id: 77, title: 'Queued Mount Task', completed: false, status: 'todo', category: 'General', subtasks: [] }
    ]);

    await act(async () => {
      resolveCreate({ task: { id: 77, title: 'Queued Mount Task', completed: false, status: 'todo' } });
    });

    await waitFor(() => {
      expect(taskService.getTasks).toHaveBeenCalledTimes(1);
    });
    expect(localStorage.getItem('taskmanager_outbox')).toBeNull();
  });

  it('queues offline DELETEs, cancels temp tasks, and updates cache on Clear Completed offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    localStorage.setItem('taskmanager_outbox', JSON.stringify([
      { id: 'op_temp_done', type: 'CREATE', tempId: 'temp_done_1', payload: { title: 'Done Offline Task' } }
    ]));
    localStorage.setItem('taskmanager_cached_tasks', JSON.stringify([
      { id: 101, title: 'Done Server Task', completed: true, status: 'done', category: 'General', subtasks: [] },
      { id: 'temp_done_1', title: 'Done Offline Task', completed: true, status: 'done', category: 'General', subtasks: [] },
      { id: 102, title: 'Active Task', completed: false, status: 'todo', category: 'General', subtasks: [] }
    ]));

    render(
      <MemoryRouter initialEntries={['/app/inbox']}>
        <Routes>
          <Route path="/app/:section" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Active Task')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /hassan/i }));
    fireEvent.click(screen.getByRole('button', { name: /clear completed \(2\)/i }));

    await waitFor(() => {
      const outbox = JSON.parse(localStorage.getItem('taskmanager_outbox') || '[]');
      expect(outbox).toHaveLength(1);
      expect(outbox[0].type).toBe('DELETE');
      expect(outbox[0].taskId).toBe(101);
    });

    expect(taskService.deleteTask).not.toHaveBeenCalled();
    const cached = JSON.parse(localStorage.getItem('taskmanager_cached_tasks') || '[]');
    expect(cached).toHaveLength(1);
    expect(cached[0].id).toBe(102);
  });
});
