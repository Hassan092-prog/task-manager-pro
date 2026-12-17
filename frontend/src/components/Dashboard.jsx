import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { taskService } from '../services/tasks';
import { authService } from '../services/auth';
import TaskList from './TaskList';
import DailyCompanion from './DailyCompanion';
import NewTaskModal from './NewTaskModal';
import CommandPalette from './CommandPalette';
import MobileBottomNav from './MobileBottomNav';
import StatsDashboard from './StatsDashboard';
import DayHeader from './DayHeader';
import AppearancePanel from './AppearancePanel';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { useTheme } from '../hooks/useTheme';
import {
  enqueueMutation,
  generateTempId,
  getCachedTasks,
  setCachedTasks,
  getOutbox,
  isTempId,
  isNetworkError
} from '../services/offlineSync';
import {
  IconInbox,
  IconCalendar,
  IconCheckCircle,
  IconClock,
  IconBarChart,
  IconTag,
  IconSearch,
  IconPlus,
  IconSun,
  IconMoon,
  IconLogOut,
  IconMenu,
  IconX,
  IconLayoutGrid,
  IconPanelRight,
  IconFilter,
  IconDownload,
  IconTrash,
  IconPalette
} from './Icons';
import { dueDateKey } from '../utils/dates';
import { listProjects, NO_PROJECT } from '../utils/projects';

const Dashboard = ({ onLogout }) => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const { section, projectTag } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Active Navigation View ('inbox', 'today', 'upcoming', 'completed', 'board', 'stats', or tag name) derived from URL
  const activeNav = useMemo(() => {
    if (projectTag) return `tag:${projectTag}`;
    if (section && ['inbox', 'today', 'upcoming', 'completed', 'board', 'stats'].includes(section)) {
      return section;
    }
    return 'inbox';
  }, [section, projectTag]);

  // View Mode: board if on /app/board or ?view=board
  const viewMode = (section === 'board' || searchParams.get('view') === 'board') ? 'board' : 'list';

  // Search Query synchronized with URL search params
  const searchQuery = searchParams.get('q') || '';
  const setSearchQuery = (newQuery) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (newQuery) next.set('q', newQuery);
      else next.delete('q');
      return next;
    }, { replace: true });
  };

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleSyncComplete = React.useCallback(() => {
    fetchTasks();
  }, []);

  const {
    isOnline,
    outboxCount,
    isSyncing,
    syncToast
  } = useOfflineSync(handleSyncComplete);

  // Side panel (week, projects, scratchpad): closed by default; the day line lives in the header
  const [isCompanionVisible, setIsCompanionVisible] = useState(false);

  // Global Command Palette state
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const prevFocusRef = useRef(null);

  // Date Filter & Filter Pills synchronized with URL search params
  const selectedDateFilter = searchParams.get('date') || null;
  const setSelectedDateFilter = (newDate) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (newDate) next.set('date', newDate);
      else next.delete('date');
      return next;
    }, { replace: true });
  };

  const activeFilterPill = searchParams.get('filter') || 'all';
  const setActiveFilterPill = (newPill) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (newPill && newPill !== 'all') next.set('filter', newPill);
      else next.delete('filter');
      return next;
    }, { replace: true });
  };

  // Declarative navigation handlers
  const handleNavigate = (targetNav) => {
    setIsMobileMenuOpen(false);
    const searchString = searchParams.toString() ? `?${searchParams.toString()}` : '';
    if (targetNav.startsWith('tag:')) {
      const tag = targetNav.replace('tag:', '');
      navigate(`/app/project/${encodeURIComponent(tag)}${searchString}`);
    } else {
      navigate(`/app/${targetNav}${searchString}`);
    }
  };

  const handleLogout = () => {
    authService.logout();
    if (onLogout) onLogout();
    navigate('/login', { replace: true });
  };

  // Lightweight Avatar Profile Popover State
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profilePopoverRef = useRef(null);
  const user = authService.getCurrentUser();
  const userInitials = (user?.username || 'U').substring(0, 2).toUpperCase();

  // Quick Task Creation Inline & Modal State
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState('medium');
  const [newCategory, setNewCategory] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  // Appearance: mode and colour, saved to the account
  const { settings: themeSettings, scheme: theme, updateTheme, toggleScheme: toggleTheme } = useTheme();
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);

  const searchInputRef = useRef(null);
  const quickInputRef = useRef(null);

  const openAppearance = () => {
    setIsProfileOpen(false);
    setIsMobileMenuOpen(false);
    setIsAppearanceOpen(true);
  };

  useEffect(() => {
    // Avoid overwriting cached offline changes with stale server data while mount sync runs.
    if (navigator.onLine && getOutbox().length > 0) {
      const cached = getCachedTasks();
      if (cached && cached.length > 0) {
        setTasks(cached);
      }
      setLoading(false);
      return;
    }
    fetchTasks();
  }, []);

  // Close popover on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        profilePopoverRef.current &&
        !profilePopoverRef.current.contains(e.target) &&
        !e.target.closest('.user-profile-trigger')
      ) {
        setIsProfileOpen(false);
      }
    };

    if (isProfileOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isProfileOpen]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Global Command Palette shortcut: Cmd+K or Ctrl+K (works from anywhere)
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (isPaletteOpen) {
          setIsPaletteOpen(false);
          if (prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
            prevFocusRef.current.focus();
          }
        } else {
          prevFocusRef.current = document.activeElement;
          setIsPaletteOpen(true);
        }
        return;
      }

      // If Command Palette is open, do not handle dashboard global shortcuts
      if (isPaletteOpen) return;

      if (e.key === 'Escape') {
        setIsProfileOpen(false);
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        if (e.key === 'Escape') {
          e.target.blur();
        }
        return;
      }

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        if (window.innerWidth <= 768) {
          setIsTaskModalOpen(true);
        } else {
          quickInputRef.current?.focus();
        }
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPaletteOpen]);

  const fetchTasks = async () => {
    setLoading(true);
    setError('');
    if (!navigator.onLine && getOutbox().length > 0) {
      setTasks(getCachedTasks());
      setLoading(false);
      return;
    }
    try {
      const tasksData = await taskService.getTasks();
      setTasks(tasksData);
      setCachedTasks(tasksData);
    } catch (err) {
      if (!navigator.onLine || isNetworkError(err)) {
        const cached = getCachedTasks();
        if (cached && cached.length > 0) {
          setTasks(cached);
        }
      } else {
        setError(err.response?.data?.error || err.response?.data?.msg || 'Failed to load tasks.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickCreate = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    setIsCreating(true);
    const taskPayload = {
      title: newTitle.trim(),
      priority: newPriority,
      category: newCategory.trim() || currentProject || NO_PROJECT,
      due_date: newDueDate ? new Date(newDueDate).toISOString() : defaultDueDate()
    };

    if (!navigator.onLine) {
      queueOfflineTaskCreation(taskPayload);
      setNewTitle('');
      setNewDueDate('');
      setIsCreating(false);
      return;
    }

    try {
      const result = await taskService.createTask(taskPayload);
      setTasks(prev => {
        const next = [result.task, ...prev];
        setCachedTasks(next);
        return next;
      });
      setNewTitle('');
      setNewDueDate('');
    } catch (err) {
      if (isNetworkError(err)) {
        queueOfflineTaskCreation(taskPayload);
        setNewTitle('');
        setNewDueDate('');
      } else {
        setError(err.response?.data?.error || err.response?.data?.msg || 'Failed to create task');
      }
    } finally {
      setIsCreating(false);
    }
  };

  // Typed on Today with no date picked: due today, so it appears where it was added.
  // 6 pm, or the next full hour once 6 pm has passed (11:59 pm at the latest), so it isn't late on arrival.
  const defaultDueDate = () => {
    if (activeNav !== 'today') return null;
    const now = new Date();
    const due = new Date(now);
    due.setHours(18, 0, 0, 0);
    if (due <= now) {
      due.setHours(now.getHours() + 1, 0, 0, 0);
      if (due.toDateString() !== now.toDateString()) {
        due.setTime(now.getTime());
        due.setHours(23, 59, 0, 0);
      }
    }
    return due.toISOString();
  };

  const queueOfflineTaskCreation = (taskPayload) => {
    const tempId = generateTempId();
    const offlineTask = {
      id: tempId,
      ...taskPayload,
      completed: taskPayload.status === 'done',
      status: taskPayload.status || 'todo',
      subtasks: taskPayload.subtasks || [],
      created_at: new Date().toISOString(),
      _isOffline: true
    };
    enqueueMutation({ type: 'CREATE', tempId, payload: taskPayload });
    setTasks(prev => {
      const next = [offlineTask, ...prev];
      setCachedTasks(next);
      return next;
    });
    return offlineTask;
  };

  const handleModalCreateTask = async (taskPayload) => {
    if (!navigator.onLine) {
      return { task: queueOfflineTaskCreation(taskPayload) };
    }

    try {
      const result = await taskService.createTask(taskPayload);
      setTasks(prev => {
        const next = [result.task, ...prev];
        setCachedTasks(next);
        return next;
      });
      return result;
    } catch (err) {
      if (isNetworkError(err)) {
        return { task: queueOfflineTaskCreation(taskPayload) };
      }
      throw err;
    }
  };

  const handleUpdateTask = async (taskId, updateData) => {
    // Optimistic update
    setTasks(prev => {
      const next = prev.map(t => {
        if (t.id !== taskId) return t;
        const updated = { ...t, ...updateData };
        if ('status' in updateData && !('completed' in updateData)) {
          updated.completed = (updateData.status === 'done');
        } else if ('completed' in updateData && !('status' in updateData)) {
          if (updateData.completed) updated.status = 'done';
          else if (t.status === 'done') updated.status = 'todo';
        }
        return updated;
      });
      setCachedTasks(next);
      return next;
    });

    if (!navigator.onLine) {
      enqueueMutation({ type: 'UPDATE', taskId, payload: updateData });
      return;
    }

    try {
      const result = await taskService.updateTask(taskId, updateData);
      setTasks(prev => {
        const next = prev.map(t => t.id === taskId ? result.task : t);
        setCachedTasks(next);
        return next;
      });
    } catch (err) {
      if (isNetworkError(err)) {
        enqueueMutation({ type: 'UPDATE', taskId, payload: updateData });
      } else {
        setError(err.response?.data?.error || err.response?.data?.msg || 'Failed to update task');
        fetchTasks();
      }
    }
  };

  const handleDeleteTask = async (taskId) => {
    setTasks(prev => {
      const next = prev.filter(t => t.id !== taskId);
      setCachedTasks(next);
      return next;
    });

    if (!navigator.onLine) {
      enqueueMutation({ type: 'DELETE', taskId });
      return;
    }

    try {
      await taskService.deleteTask(taskId);
    } catch (err) {
      if (isNetworkError(err)) {
        enqueueMutation({ type: 'DELETE', taskId });
      } else {
        setError(err.response?.data?.error || err.response?.data?.msg || 'Failed to delete task');
        fetchTasks();
      }
    }
  };

  // Date Preset Helpers for Quick-Add
  const setDueDateToday = () => {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setNewDueDate(`${year}-${month}-${day}T18:00`);
  };

  const setDueDateTomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(18, 0, 0, 0);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setNewDueDate(`${year}-${month}-${day}T18:00`);
  };

  // Profile Popover Utility Handlers
  const handleExportTasks = () => {
    const exportData = {
      exported_at: new Date().toISOString(),
      user: user?.username,
      total_tasks: tasks.length,
      tasks: tasks
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `taskmanager-pro-backup-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setIsProfileOpen(false);
  };

  const handleClearCompleted = async () => {
    const completedTasks = tasks.filter(t => t.completed);
    if (completedTasks.length === 0) return;
    if (window.confirm(`Permanently remove ${completedTasks.length} completed task${completedTasks.length === 1 ? '' : 's'}?`)) {
      const removedIds = new Set();
      let firstError = null;

      for (const t of completedTasks) {
        if (!navigator.onLine || isTempId(t.id)) {
          enqueueMutation({ type: 'DELETE', taskId: t.id });
          removedIds.add(t.id);
          continue;
        }

        try {
          await taskService.deleteTask(t.id);
          removedIds.add(t.id);
        } catch (err) {
          if (isNetworkError(err)) {
            enqueueMutation({ type: 'DELETE', taskId: t.id });
            removedIds.add(t.id);
          } else if (err.response?.status === 404) {
            removedIds.add(t.id);
          } else if (!firstError) {
            firstError = err;
          }
        }
      }

      if (removedIds.size > 0) {
        setTasks(prev => {
          const next = prev.filter(t => !removedIds.has(t.id));
          setCachedTasks(next);
          return next;
        });
      }

      if (firstError) {
        setError(firstError.response?.data?.error || firstError.response?.data?.msg || 'Failed to clear completed tasks');
      } else {
        setIsProfileOpen(false);
      }
    }
  };

  // Compute Task Counts for Sidebar Nav
  // Projects are the categories used on the user's own tasks
  const projects = useMemo(() => listProjects(tasks), [tasks]);
  const currentProject = activeNav.startsWith('tag:') ? activeNav.replace('tag:', '') : '';

  const counts = useMemo(() => {
    const now = new Date();
    const todayStr = now.toDateString();

    let inboxCount = 0;
    let todayCount = 0;
    let upcomingCount = 0;
    let completedCount = 0;

    tasks.forEach(t => {
      if (t.completed) {
        completedCount++;
      } else {
        inboxCount++;
        if (t.due_date) {
          const due = new Date(t.due_date);
          if (due.toDateString() === todayStr) {
            todayCount++;
          } else if (due > now) {
            upcomingCount++;
          }
        }
      }
    });

    return { inbox: inboxCount, today: todayCount, upcoming: upcomingCount, completed: completedCount, board: tasks.length };
  }, [tasks]);

  // Filter Tasks based on Active Nav, Date Filter, Filter Pill, & Search
  const filteredTasks = useMemo(() => {
    const now = new Date();
    const todayStr = now.toDateString();

    return tasks.filter(task => {
      // Search text
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = task.title.toLowerCase().includes(q);
        const matchesCategory = (task.category || '').toLowerCase().includes(q);
        if (!matchesTitle && !matchesCategory) return false;
      }

      // Nav View
      if (viewMode === 'board') {
        if (activeNav.startsWith('tag:')) {
          const tagName = activeNav.replace('tag:', '');
          if ((task.category || 'General').toLowerCase() !== tagName.toLowerCase()) return false;
        } else if (activeNav === 'today') {
          if (!task.due_date || new Date(task.due_date).toDateString() !== todayStr) return false;
        } else if (activeNav === 'upcoming') {
          if (!task.due_date || new Date(task.due_date) <= now || new Date(task.due_date).toDateString() === todayStr) return false;
        } else if (activeNav === 'completed') {
          if (!task.completed && task.status !== 'done') return false;
        }
        // for 'inbox' and 'board', all tasks across workflow stages are shown
      } else {
        if (activeNav === 'inbox') {
          if (task.completed) return false;
        } else if (activeNav === 'today') {
          // Today keeps finished tasks (crossed out, at the bottom) so the day reads as a whole
          if (!task.due_date) return false;
          if (new Date(task.due_date).toDateString() !== todayStr) return false;
        } else if (activeNav === 'upcoming') {
          if (task.completed || !task.due_date) return false;
          if (new Date(task.due_date) <= now || new Date(task.due_date).toDateString() === todayStr) return false;
        } else if (activeNav === 'completed') {
          if (!task.completed) return false;
        } else if (activeNav.startsWith('tag:')) {
          const tagName = activeNav.replace('tag:', '');
          if (task.completed || (task.category || 'General').toLowerCase() !== tagName.toLowerCase()) return false;
        }
      }

      // Date Filter from Companion Week Strip
      if (selectedDateFilter) {
        if (!task.due_date || dueDateKey(task.due_date) !== selectedDateFilter) {
          return false;
        }
      }

      // Filter Pill
      if (activeFilterPill !== 'all') {
        if (activeFilterPill === 'urgent') {
          if (task.priority !== 'urgent') return false;
        } else if (activeFilterPill === 'high') {
          if (task.priority !== 'high') return false;
        } else {
          if ((task.category || '').toLowerCase() !== activeFilterPill.toLowerCase()) {
            return false;
          }
        }
      }

      return true;
    });
  }, [tasks, activeNav, viewMode, searchQuery, selectedDateFilter, activeFilterPill]);

  // Today's list reads in time order: open tasks first, then what's done
  const listTasks = useMemo(() => {
    if (activeNav !== 'today' || viewMode !== 'list') return filteredTasks;
    const isDone = (t) => Boolean(t.completed || t.status === 'done');
    return [...filteredTasks].sort((a, b) =>
      (isDone(a) - isDone(b)) || (new Date(a.due_date) - new Date(b.due_date))
    );
  }, [filteredTasks, activeNav, viewMode]);

  // Heading text
  const getNavTitle = () => {
    if (activeNav === 'inbox') return 'Inbox';
    if (activeNav === 'today') return 'Today';
    if (activeNav === 'upcoming') return 'Upcoming';
    if (activeNav === 'completed') return 'Completed';
    if (activeNav === 'board') return 'Board';
    if (activeNav === 'stats') return 'Stats';
    if (activeNav.startsWith('tag:')) return activeNav.replace('tag:', '');
    return 'Tasks';
  };

  // Subtitle Context Info
  const getSubTitle = () => {
    const today = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    });
    if (selectedDateFilter) {
      const parts = selectedDateFilter.split('-');
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      return `Filtered for ${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
    }
    const n = filteredTasks.length;
    const plural = n === 1 ? '' : 's';
    if (activeNav === 'stats') return '';
    if (n === 0) return '';
    if (activeNav === 'board') return `${n} task${plural}`;
    if (activeNav === 'today') return `${today}, ${n} due`;
    if (activeNav === 'completed') return `${n} finished`;
    if (activeNav === 'upcoming') return `${n} coming up`;
    return `${n} open`;
  };

  return (
    <div className="workspace-layout">
      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside className={`sidebar ${isMobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="brand-mark" aria-hidden="true"><span /></span>
            <span>Task Manager Pro</span>
          </div>
          {isMobileMenuOpen && (
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              className="btn-icon-subtle"
            >
              <IconX size={16} />
            </button>
          )}
        </div>

        <div className="sidebar-content">
          <div className="sidebar-section">
            <button
              type="button"
              className={`nav-item ${activeNav === 'today' ? 'active' : ''}`}
              onClick={() => handleNavigate('today')}
            >
              <span className="nav-item-left">
                <IconCalendar size={15} />
                Today
              </span>
              {counts.today > 0 && <span className="nav-count">{counts.today}</span>}
            </button>

            <button
              type="button"
              className={`nav-item ${activeNav === 'inbox' ? 'active' : ''}`}
              onClick={() => handleNavigate('inbox')}
            >
              <span className="nav-item-left">
                <IconInbox size={15} />
                Inbox
              </span>
              {counts.inbox > 0 && <span className="nav-count">{counts.inbox}</span>}
            </button>

            <button
              type="button"
              className={`nav-item ${activeNav === 'upcoming' ? 'active' : ''}`}
              onClick={() => handleNavigate('upcoming')}
            >
              <span className="nav-item-left">
                <IconClock size={15} />
                Upcoming
              </span>
              {counts.upcoming > 0 && <span className="nav-count">{counts.upcoming}</span>}
            </button>

            <button
              type="button"
              className={`nav-item ${activeNav === 'board' ? 'active' : ''}`}
              onClick={() => handleNavigate('board')}
            >
              <span className="nav-item-left">
                <IconLayoutGrid size={15} />
                Board
              </span>
              {counts.board > 0 && <span className="nav-count">{counts.board}</span>}
            </button>

            <button
              type="button"
              className={`nav-item ${activeNav === 'completed' ? 'active' : ''}`}
              onClick={() => handleNavigate('completed')}
            >
              <span className="nav-item-left">
                <IconCheckCircle size={15} />
                Completed
              </span>
              {counts.completed > 0 && <span className="nav-count">{counts.completed}</span>}
            </button>

            <button
              type="button"
              className={`nav-item ${activeNav === 'stats' ? 'active' : ''}`}
              onClick={() => handleNavigate('stats')}
            >
              <span className="nav-item-left">
                <IconBarChart size={15} />
                Stats
              </span>
            </button>
          </div>

          {projects.length > 0 && (
            <div className="sidebar-section">
              <span className="sidebar-section-title">Projects</span>
              {projects.map(proj => (
                <button
                  key={proj.name}
                  type="button"
                  className={`nav-item ${activeNav === `tag:${proj.name}` ? 'active' : ''}`}
                  onClick={() => handleNavigate(`tag:${proj.name}`)}
                >
                  <span className="nav-item-left">
                    <span className="tag-dot" style={{ backgroundColor: proj.color }} />
                    {proj.name}
                  </span>
                  {proj.open > 0 && <span className="nav-count">{proj.open}</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="user-profile-trigger"
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            title="User Profile & Utilities"
            aria-expanded={isProfileOpen}
          >
            <div className="user-avatar-sm">{userInitials}</div>
            <span className="user-name-text">{user?.username || 'User'}</span>
          </button>

          <div className="footer-actions">
            <button
              type="button"
              onClick={toggleTheme}
              className="btn-icon-subtle"
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-icon-subtle"
              title="Sign out"
              aria-label="Sign out"
            >
              <IconLogOut size={15} />
            </button>
          </div>

          {/* Lightweight Anchored Avatar Popover */}
          {isProfileOpen && (
            <div className="profile-popover" ref={profilePopoverRef}>
              <div className="popover-user-header">
                <div className="popover-avatar">{userInitials}</div>
                <div className="popover-user-info">
                  <div className="popover-username">{user?.username || 'User'}</div>
                  <div className="popover-email">{user?.email || 'Local Workspace'}</div>
                </div>
              </div>

              <div className="popover-divider" />

              <div className="popover-section-label">Workspace Utilities</div>
              <button
                type="button"
                className="popover-menu-item"
                onClick={handleExportTasks}
              >
                <IconDownload size={13} />
                <span>Export Tasks (JSON)</span>
              </button>

              {counts.completed > 0 && (
                <button
                  type="button"
                  className="popover-menu-item text-danger"
                  onClick={handleClearCompleted}
                >
                  <IconTrash size={13} />
                  <span>Clear Completed ({counts.completed})</span>
                </button>
              )}

              <div className="popover-divider" />

              <button
                type="button"
                className="popover-menu-item"
                onClick={openAppearance}
              >
                <IconPalette size={13} />
                <span>Appearance</span>
              </button>

              <div className="popover-divider" />

              <button
                type="button"
                className="popover-menu-item"
                onClick={handleLogout}
              >
                <IconLogOut size={13} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="main-viewport">
        {/* Unified Responsive Topbar */}
        <div className="viewport-topbar">
          <div className="view-heading-group">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="btn-icon-subtle mobile-menu-btn"
              aria-label="Open sidebar menu"
              title="Open menu"
            >
              <IconMenu size={18} />
            </button>
            {!isOnline && (
              <div className="offline-pill" role="status" aria-live="polite">
                <span className="offline-dot"></span>
                <span>Offline (Cached)</span>
              </div>
            )}
            {outboxCount > 0 && (
              <div
                className="sync-pending-pill"
                role="status"
                aria-live="polite"
                title={`${outboxCount} offline changes pending sync`}
              >
                <span className={`sync-dot ${isSyncing ? 'is-syncing' : ''}`}></span>
                <span>{outboxCount} pending sync</span>
              </div>
            )}
            {syncToast && (
              <div className="sync-toast" role="status" aria-live="polite">
                <span className="sync-toast-icon">✓</span>
                <span>{syncToast}</span>
              </div>
            )}
          </div>

          <div className="topbar-controls">
            <div className="search-wrapper desktop-only-search">
              <IconSearch size={14} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks"
                className="search-field"
              />
            </div>

            <button
              type="button"
              onClick={() => setIsCompanionVisible(!isCompanionVisible)}
              className={`btn-icon-subtle ${isCompanionVisible ? 'active-icon' : ''}`}
              title="Show or hide the side panel"
              aria-label="Show or hide the side panel"
            >
              <IconPanelRight size={15} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="btn-icon-subtle mobile-theme-btn"
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
            </button>
          </div>
        </div>

        {/* Dual-Pane Center Row: Task Stream + Daily Companion */}
        <div className="workspace-center-row">
          {/* Focused Task Stream Body */}
          <main className="viewport-body">
            <DayHeader
              title={getNavTitle()}
              subtitle={getSubTitle()}
              isToday={activeNav === 'today' && !selectedDateFilter}
              tasks={tasks}
            >
              {selectedDateFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedDateFilter(null)}
                  className="btn-clear-date-tag"
                >
                  Clear date filter
                </button>
              )}
            </DayHeader>

            {error && (
              <div className="auth-error-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError('')}
                  style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Frictionless Inline Quick-Add Task Input (Desktop Only) */}
            {activeNav !== 'stats' && (
              <form onSubmit={handleQuickCreate} className="quick-add-container desktop-only-quick-add">
                <div className="quick-add-main-row">
                  <IconPlus size={16} />
                  <input
                    ref={quickInputRef}
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={activeNav === 'today' ? 'Add a task for today' : 'Add a task'}
                    aria-label="New task title"
                    className="quick-add-input"
                  />
                </div>

                {newTitle.trim() && (
                  <div className="quick-add-options-row">
                    <div className="quick-selectors">
                      <div className="selector-chip-wrapper">
                        <span className={`prio-dot-indicator prio-dot-${newPriority}`} />
                        <select
                          value={newPriority}
                          onChange={(e) => setNewPriority(e.target.value)}
                          className="selector-select"
                        >
                          <option value="urgent">Urgent</option>
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </div>

                      <input
                        type="text"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        placeholder={currentProject || 'Project'}
                        aria-label="Project"
                        list="project-suggestions"
                        maxLength={50}
                        className="selector-select selector-project"
                      />
                      <datalist id="project-suggestions">
                        {projects.map(p => <option key={p.name} value={p.name} />)}
                      </datalist>

                      <div className="date-preset-buttons">
                        <button
                          type="button"
                          onClick={setDueDateToday}
                          className="date-preset-btn"
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={setDueDateTomorrow}
                          className="date-preset-btn"
                        >
                          Tomorrow
                        </button>
                        <input
                          type="datetime-local"
                          value={newDueDate}
                          onChange={(e) => setNewDueDate(e.target.value)}
                          className="selector-date"
                          title="Set Due Date"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isCreating}
                      className="btn-submit-quick"
                    >
                      {isCreating ? 'Adding…' : 'Add task'}
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Mobile Navigation & Full-Width Search Bar (Replaces top add bar on small screens) */}
            {activeNav !== 'stats' && (
              <div className="mobile-search-nav-container">
                <div className="mobile-search-bar">
                  <IconSearch size={15} className="mobile-search-icon" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks"
                    className="mobile-search-input"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="mobile-search-clear"
                      aria-label="Clear search"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Horizontal Scrollable View & Project Switcher */}
                <div className="mobile-nav-chips-bar">
                  {[
                    { id: 'inbox', label: 'Inbox', count: counts.inbox, icon: <IconInbox size={12} /> },
                    { id: 'today', label: 'Today', count: counts.today, icon: <IconCalendar size={12} /> },
                    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming, icon: <IconClock size={12} /> },
                    { id: 'completed', label: 'Done', count: counts.completed, icon: <IconCheckCircle size={12} /> },
                    ...projects.map(p => ({ id: `tag:${p.name}`, label: p.name, dot: p.color }))
                  ].map(nav => (
                    <button
                      key={nav.id}
                      type="button"
                      className={`mobile-nav-chip ${activeNav === nav.id ? 'active' : ''}`}
                      onClick={() => handleNavigate(nav.id)}
                    >
                      {nav.icon && <span className="mobile-nav-chip-icon">{nav.icon}</span>}
                      {nav.dot && <span className="tag-dot" style={{ backgroundColor: nav.dot }} />}
                      <span>{nav.label}</span>
                      {nav.count > 0 && (
                        <span className="mobile-nav-chip-count">{nav.count}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Filter Strip (1-Click Slicing) */}
            {activeNav !== 'stats' && (
              <div className="quick-filter-strip">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'urgent', label: 'Urgent', prio: 'urgent' },
                  { id: 'high', label: 'High', prio: 'high' },
                  ...(currentProject ? [] : projects.map(p => ({ id: p.name, label: p.name })))
                ].map(pill => (
                  <button
                    key={pill.id}
                    type="button"
                    className={`filter-pill-btn ${activeFilterPill === pill.id ? 'active' : ''}`}
                    onClick={() => setActiveFilterPill(activeFilterPill === pill.id ? 'all' : pill.id)}
                    aria-pressed={activeFilterPill === pill.id}
                  >
                    {pill.prio && <span className={`prio-dot-indicator prio-dot-${pill.prio}`} aria-hidden="true" />}
                    {pill.label}
                  </button>
                ))}
              </div>
            )}

            {/* Task Stream Collection or Productivity Stats */}
            {activeNav === 'stats' ? (
              <StatsDashboard tasks={tasks} />
            ) : loading && tasks.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Loading your tasks…
              </div>
            ) : (
              <TaskList
                tasks={listTasks}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
                viewMode={viewMode}
                activeNav={activeNav}
              />
            )}
          </main>

          {/* Right Daily Companion Panel / Drawer */}
          {isCompanionVisible && (
            <>
              <div
                className="companion-backdrop"
                onClick={() => setIsCompanionVisible(false)}
                aria-hidden="true"
              />
              <DailyCompanion
                tasks={tasks}
                selectedDateFilter={selectedDateFilter}
                onSelectDate={(d) => setSelectedDateFilter(d)}
                onClearDateFilter={() => setSelectedDateFilter(null)}
                onClose={() => setIsCompanionVisible(false)}
              />
            </>
          )}
        </div>
      </div>

      {/* Floating Action Button (Hovering button on bottom right for phone and smaller screens) */}
      <button
        type="button"
        onClick={() => setIsTaskModalOpen(true)}
        className="mobile-fab-btn"
        title="Add new task"
        aria-label="Add new task"
      >
        <IconPlus size={24} />
      </button>

      {/* New Task Popup Modal Window */}
      <NewTaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        onSubmit={handleModalCreateTask}
        defaultCategory={currentProject || NO_PROJECT}
        projects={projects.map(p => p.name)}
      />

      <AppearancePanel
        isOpen={isAppearanceOpen}
        onClose={() => setIsAppearanceOpen(false)}
        settings={themeSettings}
        scheme={theme}
        onChange={updateTheme}
      />

      {/* Global Command Palette (Cmd+K / Ctrl+K) */}
      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => {
          setIsPaletteOpen(false);
          if (prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
            prevFocusRef.current.focus();
          }
        }}
        tasks={tasks}
        navigate={handleNavigate}
        onToggleCompanion={() => setIsCompanionVisible(v => !v)}
        onToggleTheme={toggleTheme}
        onOpenAppearance={openAppearance}
        onNewTask={() => setIsTaskModalOpen(true)}
        onClearCompleted={handleClearCompleted}
        theme={theme}
      />

      {/* Mobile Bottom Navigation Bar (<= 768px viewports) */}
      <MobileBottomNav
        activeNav={activeNav}
        onNavigate={handleNavigate}
        isCompanionVisible={isCompanionVisible}
        onToggleCompanion={() => setIsCompanionVisible(v => !v)}
        taskCount={counts.inbox}
      />
    </div>
  );
};

export default Dashboard;