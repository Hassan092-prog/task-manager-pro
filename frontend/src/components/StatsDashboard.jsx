import React, { useMemo, useState } from 'react';
import { localDateKey } from '../utils/dates';
import './StatsDashboard.css';

/** Local 'YYYY-MM-DD' of the day a task was finished, or null. Tasks finished before
 *  completed_at existed fall back to their last change. */
const finishedOn = (task) => {
  const ts = task.completed_at || task.updated_at || task.created_at;
  const d = ts ? new Date(ts) : null;
  return d && !isNaN(d.getTime()) ? localDateKey(d) : null;
};

/** The Stats page: a few plain sentences, the last 14 days as a chart (hand-drawn SVG,
 *  no chart library), and how far along each project and priority is. */
const StatsDashboard = ({ tasks = [] }) => {
  const [hoveredPoint, setHoveredPoint] = useState(null);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completedTasks = tasks.filter(t => t.completed);
    const completed = completedTasks.length;
    const pending = total - completed;

    // Every day on which at least one task was finished
    const completionDays = new Set(completedTasks.map(finishedOn).filter(Boolean));

    // Current streak: days in a row ending today. With nothing finished yet today,
    // a run up to yesterday still counts.
    const now = new Date();
    const day = new Date(now);
    if (!completionDays.has(localDateKey(day))) day.setDate(day.getDate() - 1);
    let currentStreak = 0;
    while (completionDays.has(localDateKey(day))) {
      currentStreak++;
      day.setDate(day.getDate() - 1);
    }

    // Best streak: the longest run of consecutive days
    let bestStreak = 0;
    let run = 0;
    let previous = null;
    Array.from(completionDays).sort().forEach(key => {
      const [y, m, d] = key.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      // Rounded because a day can be 23 or 25 hours when the clocks change
      const gap = previous && Math.round((date - previous) / (1000 * 60 * 60 * 24));
      run = gap === 1 ? run + 1 : 1;
      bestStreak = Math.max(bestStreak, run);
      previous = date;
    });

    // Tasks finished on each of the last 14 days
    const velocity14Days = [];
    let completedIn14DaysCount = 0;

    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = localDateKey(d);
      const count = completedTasks.filter(t => finishedOn(t) === key).length;

      completedIn14DaysCount += count;
      const monthName = d.toLocaleDateString(undefined, { month: 'short' });
      const dayNum = d.getDate();
      velocity14Days.push({
        dateKey: key,
        label: `${monthName} ${dayNum}`,
        count
      });
    }

    const velocityAvg = (completedIn14DaysCount / 14).toFixed(1);

    // Per project ("General" is the server's name for no project)
    const categoryMap = {};
    tasks.forEach(t => {
      const raw = (t.category || '').trim();
      const cat = !raw || raw.toLowerCase() === 'general' ? 'No project' : raw;
      if (!categoryMap[cat]) {
        categoryMap[cat] = { total: 0, completed: 0 };
      }
      categoryMap[cat].total++;
      if (t.completed) categoryMap[cat].completed++;
    });

    const categoryBreakdown = Object.entries(categoryMap)
      .map(([name, data]) => ({
        name,
        total: data.total,
        completed: data.completed,
        rate: Math.round((data.completed / data.total) * 100)
      }))
      .sort((a, b) => b.total - a.total);

    // Per priority
    const priorities = ['urgent', 'high', 'medium', 'low'];
    const priorityBreakdown = priorities.map(prio => {
      const prioTasks = tasks.filter(t => (t.priority || 'medium').toLowerCase() === prio);
      const prioComp = prioTasks.filter(t => t.completed).length;
      return {
        priority: prio,
        total: prioTasks.length,
        completed: prioComp,
        rate: prioTasks.length > 0 ? Math.round((prioComp / prioTasks.length) * 100) : 0
      };
    });

    return {
      total,
      completed,
      pending,
      currentStreak,
      bestStreak,
      velocityAvg,
      velocity14Days,
      categoryBreakdown,
      priorityBreakdown
    };
  }, [tasks]);

  // Chart geometry, in SVG units
  const chartHeight = 160;
  const chartWidth = 640;
  const paddingX = 24;
  const paddingTop = 20;
  const paddingBottom = 30;

  const maxDailyCount = Math.max(
    ...stats.velocity14Days.map(d => d.count),
    4 // so a single task doesn't fill the whole height
  );

  const points = stats.velocity14Days.map((d, index) => {
    const x = paddingX + (index / 13) * (chartWidth - paddingX * 2);
    const usableHeight = chartHeight - paddingTop - paddingBottom;
    const y = chartHeight - paddingBottom - (d.count / maxDailyCount) * usableHeight;
    return { x, y, ...d };
  });

  const polylinePoints = points.map(p => `${p.x},${p.y}`).join(' ');
  const areaPath = `M ${points[0].x},${chartHeight - paddingBottom} ` +
    points.map(p => `L ${p.x},${p.y}`).join(' ') +
    ` L ${points[points.length - 1].x},${chartHeight - paddingBottom} Z`;

  return (
    <div className="stats-dashboard" data-testid="stats-dashboard">
      {/* Summary sentences */}
      <ul className="stats-summary">
        <li data-testid="kpi-completed">
          <strong>{stats.completed}</strong> of {stats.total} {stats.total === 1 ? 'task' : 'tasks'} done
          {stats.total > 0 && <>, {stats.pending} still open</>}.
        </li>
        <li data-testid="kpi-streak">
          {stats.currentStreak > 0 ? (
            <><strong>{stats.currentStreak}</strong> {stats.currentStreak === 1 ? 'day' : 'days'} in a row with something finished</>
          ) : (
            <>Nothing finished today or yesterday</>
          )}
          {stats.bestStreak > stats.currentStreak && <>; your best run is {stats.bestStreak} days</>}.
        </li>
        <li data-testid="kpi-velocity">
          About <strong>{stats.velocityAvg}</strong> a day over the last two weeks.
        </li>
      </ul>

      {/* Tasks finished per day */}
      <div className="stats-section-card" data-testid="stats-velocity-chart">
        <div className="stats-card-header">
          <div className="stats-card-title-group">
            <h2 className="stats-card-title">Tasks finished per day</h2>
            <p className="stats-card-subtitle">Last 14 days</p>
          </div>
        </div>

        <div className="stats-svg-container">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="velocity-svg-chart"
            aria-label="14-day completion velocity graph"
            role="img"
          >
            <defs>
              <linearGradient id="velocityGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-solid, #6366f1)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--accent-solid, #6366f1)" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Grid: baseline and top */}
            <line
              x1={paddingX}
              y1={chartHeight - paddingBottom}
              x2={chartWidth - paddingX}
              y2={chartHeight - paddingBottom}
              className="chart-grid-line"
            />
            <line
              x1={paddingX}
              y1={paddingTop}
              x2={chartWidth - paddingX}
              y2={paddingTop}
              className="chart-grid-line subtle"
            />

            <path d={areaPath} fill="url(#velocityGradient)" />

            <polyline
              points={polylinePoints}
              fill="none"
              className="chart-polyline"
            />

            {/* A point per day; hover, touch or focus it for the count */}
            {points.map((p, i) => (
              <g key={p.dateKey}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hoveredPoint === i ? 6 : 4}
                  className={`chart-data-node ${p.count > 0 ? 'has-data' : ''} ${hoveredPoint === i ? 'is-hovered' : ''}`}
                  onMouseEnter={() => setHoveredPoint(i)}
                  onMouseLeave={() => setHoveredPoint(null)}
                  onTouchStart={() => setHoveredPoint(i)}
                  tabIndex="0"
                  aria-label={`${p.label}: ${p.count} tasks completed`}
                />
                {/* Date under every second point */}
                {(i % 2 === 0 || i === 13) && (
                  <text
                    x={p.x}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    className="chart-axis-label"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            ))}
          </svg>

          {/* Tooltip for the point under the pointer */}
          {hoveredPoint !== null && points[hoveredPoint] && (
            <div
              className="chart-tooltip"
              style={{
                left: `${(points[hoveredPoint].x / chartWidth) * 100}%`,
                top: `${(points[hoveredPoint].y / chartHeight) * 100}%`
              }}
            >
              <div className="tooltip-date">{points[hoveredPoint].label}</div>
              <div className="tooltip-count">
                <strong>{points[hoveredPoint].count}</strong> task{points[hoveredPoint].count === 1 ? '' : 's'} completed
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="stats-breakdown-grid">
        <div className="stats-section-card" data-testid="stats-category-breakdown">
          <div className="stats-card-header">
            <div className="stats-card-title-group">
              <h2 className="stats-card-title">By project</h2>
            </div>
          </div>

          <div className="category-bars-list">
            {stats.categoryBreakdown.length === 0 ? (
              <div className="stats-empty-notice">No tasks yet</div>
            ) : (
              stats.categoryBreakdown.map(cat => (
                <div key={cat.name} className="category-bar-row">
                  <div className="category-bar-meta">
                    <span className="category-bar-name">{cat.name}</span>
                    <span className="category-bar-counts">
                      {cat.completed} of {cat.total} done
                    </span>
                  </div>
                  <div className="category-progress-track">
                    <div
                      className="category-progress-fill"
                      style={{ width: `${cat.rate}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="stats-section-card" data-testid="stats-priority-breakdown">
          <div className="stats-card-header">
            <div className="stats-card-title-group">
              <h2 className="stats-card-title">By priority</h2>
            </div>
          </div>

          <div className="category-bars-list">
            {stats.priorityBreakdown.filter(prio => prio.total > 0).map(prio => (
              <div key={prio.priority} className="category-bar-row">
                <div className="category-bar-meta">
                  <span className="category-bar-name">
                    {prio.priority.charAt(0).toUpperCase() + prio.priority.slice(1)}
                  </span>
                  <span className="category-bar-counts">
                    {prio.completed} of {prio.total} done
                  </span>
                </div>
                <div className="category-progress-track">
                  <div
                    className={`category-progress-fill prio-fill-${prio.priority}`}
                    style={{ width: `${prio.rate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StatsDashboard;
