// Raw Studio CEO Dashboard - Main App

const API_BASE = '';
let currentView = 'dashboard';
let refreshInterval;
let countdownInterval;
let countdownValue = 60;
let currentChatFilter = 'all';
let expandedMessages = new Set();
let expandedTasks = new Set();
let strategyEditMode = false;
let strategyExpanded = false;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initClock();
  initHashRouting();
  startAutoRefresh();
  createMobileMenuToggle();
});

// Clock
function initClock() {
  const updateClock = () => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const clockEl = document.getElementById('current-time');
    if (clockEl) clockEl.textContent = timeStr;
  };
  updateClock();
  setInterval(updateClock, 1000);
}

// Navigation
function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const view = item.dataset.view;
      // Set hash to enable proper routing
      location.hash = view;
    });
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    loadView(currentView, true);
    resetCountdown();
  });
}

// Hash-based routing
function initHashRouting() {
  // Listen for hash changes
  window.addEventListener('hashchange', () => {
    const view = location.hash.replace('#', '') || 'dashboard';
    const navItem = document.querySelector(`.nav-item[data-view="${view}"]`);
    if (navItem) {
      setActiveNav(navItem);
    }
    loadView(view);
  });

  // Load initial view based on hash
  const initialView = location.hash.replace('#', '') || 'dashboard';
  const navItem = document.querySelector(`.nav-item[data-view="${initialView}"]`);
  if (navItem) {
    setActiveNav(navItem);
  }
  loadView(initialView);
}

function setActiveNav(activeItem) {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.remove('active');
  });
  activeItem.classList.add('active');
}

function createMobileMenuToggle() {
  const btn = document.createElement('button');
  btn.className = 'mobile-menu-toggle';
  btn.innerHTML = '☰';
  btn.addEventListener('click', () => {
    document.querySelector('.sidebar').classList.toggle('open');
  });
  document.body.appendChild(btn);
}

// View Loading
async function loadView(view, force = false) {
  currentView = view;
  const content = document.getElementById('content');
  const title = document.getElementById('page-title');
  
  const titles = {
    dashboard: 'Dashboard',
    tasks: 'Task Board',
    'team-chat': 'Team Chat',
    analytics: 'Analytics'
  };
  title.textContent = titles[view] || 'Dashboard';
  
  if (!force || content.children.length === 0) {
    content.innerHTML = '<div class="loading"><span class="spinner">⟳</span> Loading...</div>';
  }
  
  await renderAgentStatusPanel();
  
  try {
    content.classList.add('view-enter');
    switch(view) {
      case 'dashboard':
        await renderDashboard(content);
        break;
      case 'tasks':
        await renderKanbanBoard(content);
        break;
      case 'team-chat':
        await renderTeamChat(content);
        break;
      case 'analytics':
        await renderAnalytics(content);
        break;
    }
    // Remove animation class after it completes
    setTimeout(() => content.classList.remove('view-enter'), 400);
    updateLastUpdated();
  } catch (err) {
    content.classList.remove('view-enter');
    content.innerHTML = `<div class="error-state">Error loading ${view}: ${err.message}</div>`;
  }
}

// ========== DASHBOARD VIEW ==========

async function renderDashboard(container) {
  try {
    const [tasksRes, activityRes, strategyRes, kpisRes, cronRes] = await Promise.all([
      fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/activity?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/strategy/html?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/kpis?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/cron/next?_t=${Date.now()}`)
    ]);
    
    const tasksData = await tasksRes.json();
    const activities = await activityRes.json();
    const strategyData = await strategyRes.json();
    const kpis = await kpisRes.json();
    const cronData = await cronRes.json();
    
    // Calculate stats
    const today = new Date().toISOString().split('T')[0];
    const tasksCompletedToday = tasksData.tasks.filter(t => 
      t.status === 'done' && t.created === today
    ).length;
    
    // Count active sessions (files < 24h old)
    let activeSessions = 0;
    const agentSessions = {
      dev: '/Users/rawy/.openclaw/agents/dev/sessions',
      scout: '/Users/rawy/.openclaw/agents/scout/sessions',
      content: '/Users/rawy/.openclaw/agents/content/sessions'
    };
    
    let html = '<div class="dashboard-container">';
    
    // Middle section - Two columns
    html += '<div class="dashboard-middle">';
    
    // Left: Recent Activity
    html += `
      <div class="activity-feed">
        <div class="activity-feed-header">
          📝 Recent Activity
        </div>
        <div class="activity-feed-list">
          ${activities.length === 0 
            ? '<div class="activity-empty">No recent activity</div>'
            : activities.map(a => `
              <div class="activity-item">
                <span class="activity-timestamp">${formatTime(a.timestamp)}</span>
                <span class="activity-agent-icon">${getAgentEmoji(a.agent)}</span>
                <span class="activity-description">${escapeHtml(a.description)}</span>
              </div>
            `).join('')
          }
        </div>
      </div>
    `;
    
    // Right: Action Items
    const actionItems = tasksData.tasks.filter(t => 
      t.status === 'needs-approval' || t.status === 'blocked'
    );
    
    html += `
      <div class="action-items">
        <div class="action-items-header">
          🚨 Action Items
        </div>
        <div class="action-items-list">
          ${actionItems.length === 0
            ? '<div class="activity-empty">No action items</div>'
            : actionItems.map(item => `
              <div class="action-item">
                <span class="action-item-type">${item.status === 'blocked' ? 'Blocked' : 'Needs Approval'}</span>
                <div class="action-item-content">
                  <div class="action-item-title">${escapeHtml(item.title)}</div>
                  <div class="action-item-meta">${getAgentEmoji(item.assignee)} ${item.assignee} • ${item.id}</div>
                </div>
                <div class="action-item-actions">
                  <button class="btn-action btn-action-approve" onclick="updateTaskStatus('${item.id}', 'done')" title="Approve">✅</button>
                  <button class="btn-action btn-action-reject" onclick="updateTaskStatus('${item.id}', 'queued')" title="Reject">❌</button>
                </div>
              </div>
            `).join('')
          }
        </div>
      </div>
    `;
    
    html += '</div>'; // End middle section
    
    // Bottom: Stats
    html += '<div class="dashboard-stats">';
    
    html += `
      <div class="stat-card">
        <div class="stat-card-value">${tasksCompletedToday}</div>
        <div class="stat-card-label">Tasks Completed Today</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-value">${kpis.activeAgents}</div>
        <div class="stat-card-label">Active Agents</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-value small-text">${cronData.formattedTime || 'Tonight 23:00'}</div>
        <div class="stat-card-label">Next Scheduled Job</div>
      </div>
    `;
    
    html += '</div>'; // End stats
    
    // Collapsible Strategy Panel
    html += `
      <div class="strategy-panel ${strategyExpanded ? 'expanded' : ''}" id="strategy-panel">
        <div class="strategy-panel-header" onclick="toggleStrategyPanel()">
          <span class="strategy-panel-title">🎯 Strategy</span>
          <span class="strategy-panel-arrow">▶</span>
        </div>
        <div class="strategy-panel-content">
          <div class="strategy-panel-inner">
            ${strategyEditMode ? `
              <form class="strategy-edit-form" onsubmit="saveStrategy(event)">
                <textarea class="strategy-textarea" id="strategy-textarea">${escapeHtml(strategyData.content)}</textarea>
                <div class="strategy-edit-actions">
                  <button type="button" class="btn" onclick="cancelStrategyEdit()">Cancel</button>
                  <button type="submit" class="btn btn-primary">Save Changes</button>
                </div>
              </form>
            ` : `
              <div class="strategy-panel-actions">
                <button class="btn" onclick="enableStrategyEdit()">✏️ Edit</button>
              </div>
              <div class="strategy-content">${strategyData.html}</div>
            `}
          </div>
        </div>
      </div>
    `;
    
    html += '</div>'; // End dashboard container
    
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div class="error-state">Error loading dashboard: ${err.message}</div>`;
  }
}

function toggleStrategyPanel() {
  strategyExpanded = !strategyExpanded;
  const panel = document.getElementById('strategy-panel');
  if (panel) {
    panel.classList.toggle('expanded', strategyExpanded);
  }
}

function enableStrategyEdit() {
  strategyEditMode = true;
  loadView('dashboard', true);
}

function cancelStrategyEdit() {
  strategyEditMode = false;
  loadView('dashboard', true);
}

async function saveStrategy(event) {
  event.preventDefault();
  const content = document.getElementById('strategy-textarea').value;
  
  try {
    const response = await fetch(`${API_BASE}/api/strategy`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    });
    
    if (response.ok) {
      strategyEditMode = false;
      loadView('dashboard', true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error saving strategy: ${err.message}`);
  }
}

// ========== KANBAN BOARD VIEW ==========

async function renderKanbanBoard(container) {
  const response = await fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`);
  const data = await response.json();
  
  const columns = {
    queued: { title: 'Queued', class: 'queued', tasks: [] },
    'in-progress': { title: 'In Progress', class: 'in-progress', tasks: [] },
    done: { title: 'Done', class: 'done', tasks: [] },
    'needs-approval': { title: 'Needs Approval', class: 'needs-approval', tasks: [] }
  };
  
  data.tasks.forEach(task => {
    const statusKey = task.status.replace(/\s+/g, '-');
    if (columns[statusKey]) {
      columns[statusKey].tasks.push(task);
    } else {
      columns.queued.tasks.push(task);
    }
  });
  
  let html = `
    <div class="kanban-actions">
      <button class="btn btn-primary" onclick="showNewTaskModal()">+ New Task</button>
    </div>
    <div class="kanban-board">
  `;
  
  for (const [key, column] of Object.entries(columns)) {
    html += `
      <div class="kanban-column">
        <div class="kanban-column-header ${column.class}">
          <span>${column.title}</span>
          <span class="kanban-column-count">${column.tasks.length}</span>
        </div>
        <div class="kanban-column-body">
          ${column.tasks.length === 0 
            ? '<div class="kanban-empty">No tasks</div>'
            : column.tasks.map(task => renderKanbanCard(task)).join('')
          }
        </div>
      </div>
    `;
  }
  
  html += '</div>';
  container.innerHTML = html;
}

function renderKanbanCard(task) {
  const isExpanded = expandedTasks.has(task.id);
  const priorityClass = task.priority || 'medium';
  const assigneeClass = task.assignee || 'ops';
  
  // Determine next status buttons
  const nextButtons = [];
  if (task.status === 'queued') {
    nextButtons.push(`<button class="kanban-card-btn to-progress" onclick="updateTaskStatus('${task.id}', 'in-progress')">▶ In Progress</button>`);
  }
  if (task.status === 'in-progress') {
    nextButtons.push(`<button class="kanban-card-btn to-done" onclick="updateTaskStatus('${task.id}', 'done')">✓ Done</button>`);
    nextButtons.push(`<button class="kanban-card-btn to-approval" onclick="updateTaskStatus('${task.id}', 'needs-approval')">👁 Needs Approval</button>`);
  }
  if (task.status === 'needs-approval') {
    nextButtons.push(`<button class="kanban-card-btn to-done" onclick="updateTaskStatus('${task.id}', 'done')">✓ Approve</button>`);
    nextButtons.push(`<button class="kanban-card-btn" onclick="updateTaskStatus('${task.id}', 'queued')">↩ Reject</button>`);
  }
  
  return `
    <div class="kanban-card ${isExpanded ? 'expanded' : ''}" data-task-id="${task.id}">
      <div class="kanban-card-header" onclick="toggleTaskExpand('${task.id}')">
        <span class="kanban-card-title">${escapeHtml(task.title)}</span>
        <span class="kanban-card-priority ${priorityClass}"></span>
      </div>
      <div class="kanban-card-meta">
        <span class="kanban-card-assignee ${assigneeClass}">${getAgentEmoji(task.assignee)} ${task.assignee || 'Unassigned'}</span>
        <span class="kanban-card-date">${formatDate(task.created)}</span>
      </div>
      ${isExpanded ? `
        <div class="kanban-card-expanded">
          ${task.description ? `<div class="kanban-card-description">${escapeHtml(task.description)}</div>` : ''}
          ${task.deadline ? `<div class="kanban-card-deadline">📅 Deadline: ${formatDate(task.deadline)}</div>` : ''}
          <div class="kanban-card-actions">
            ${nextButtons.join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function toggleTaskExpand(taskId) {
  if (expandedTasks.has(taskId)) {
    expandedTasks.delete(taskId);
  } else {
    expandedTasks.add(taskId);
  }
  // Re-render current view to show/hide expanded content
  if (currentView === 'tasks') {
    const content = document.getElementById('content');
    renderKanbanBoard(content);
  }
}

// ========== TEAM CHAT VIEW ==========

async function renderTeamChat(container) {
  const response = await fetch(`${API_BASE}/api/team-chat?agent=${currentChatFilter}&_t=${Date.now()}`);
  const sessions = await response.json();

  let html = `
    <div class="chat-filter-bar">
      <button class="chat-filter-btn agent-all ${currentChatFilter === 'all' ? 'active' : ''}" onclick="setChatFilter('all')">All</button>
      <button class="chat-filter-btn agent-dev ${currentChatFilter === 'dev' ? 'active' : ''}" onclick="setChatFilter('dev')">💻 Dev</button>
      <button class="chat-filter-btn agent-scout ${currentChatFilter === 'scout' ? 'active' : ''}" onclick="setChatFilter('scout')">🔍 Scout</button>
      <button class="chat-filter-btn agent-content ${currentChatFilter === 'content' ? 'active' : ''}" onclick="setChatFilter('content')">✍️ Content</button>
    </div>
  `;

  if (sessions.length === 0) {
    html += renderEmptyState('No team conversations found', '💬');
    container.innerHTML = html;
    return;
  }

  html += `
    <div class="unified-chat-container">
      <div class="unified-chat-header">
        <span class="unified-chat-title">💬 Team Chat</span>
        <span class="unified-chat-count">${sessions.length} sessions</span>
      </div>
      <div class="unified-chat-timeline" id="chat-timeline">
  `;

  sessions.forEach((session, index) => {
    const agent = session.agent;
    const agentColor = getAgentColorClass(agent);
    const agentEmoji = getAgentEmoji(agent);
    const sessionTime = session.timestamp ? formatDateTime(session.timestamp) : '';
    
    const instruction = session.messages.find(m => m.role === 'user');
    const result = session.messages.find(m => m.role === 'assistant');
    
    if (index > 0) {
      html += `<div class="session-separator"></div>`;
    }
    
    html += `<div class="session-pair" data-session-id="${session.sessionId}">`;
    
    html += `
      <div class="session-pair-header">
        <div class="session-agent-badge ${agentColor}">
          <span class="session-agent-emoji">${agentEmoji}</span>
          <span class="session-agent-name">${agent}</span>
        </div>
        <time class="session-time">${sessionTime}</time>
      </div>
    `;
    
    if (instruction) {
      const messageId = `${session.sessionId}-instruction`;
      const content = renderExpandableContent(instruction.content, messageId, 200);
      html += `
        <div class="session-message instruction">
          <div class="message-avatar agent-rawy">
            <span class="avatar-emoji">⚙️</span>
          </div>
          <div class="session-message-body">
            <div class="session-message-header">
              <span class="message-from agent-rawy">Rawy</span>
              <span class="message-arrow">→</span>
              <span class="message-to ${agentColor}">@${agent}</span>
            </div>
            <div class="message-content">${content}</div>
          </div>
        </div>
      `;
    }
    
    if (result) {
      const messageId = `${session.sessionId}-result`;
      const content = renderExpandableContent(result.content, messageId, 300);
      const fileMentions = extractFileMentions(result.content);
      
      html += `
        <div class="session-message result ${agentColor}">
          <div class="message-avatar ${agentColor}">
            <span class="avatar-emoji">${agentEmoji}</span>
          </div>
          <div class="session-message-body">
            <div class="session-message-header">
              <span class="message-from ${agentColor}">${agent}</span>
              <span class="message-arrow">→</span>
              <span class="message-to agent-rawy">@Rawy</span>
            </div>
            <div class="message-content">${content}</div>
            ${fileMentions.length > 0 ? `
              <div class="message-files">
                ${fileMentions.map(f => `<span class="message-file">📄 ${escapeHtml(f)}</span>`).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }
    
    html += `</div>`;
  });

  html += `
      </div>
    </div>
  `;
  
  container.innerHTML = html;
}

function setChatFilter(filter) {
  currentChatFilter = filter;
  loadView('team-chat', true);
}

function renderExpandableContent(text, messageId, maxLength) {
  if (text.length <= maxLength) {
    return escapeHtml(text);
  }
  
  const isExpanded = expandedMessages.has(messageId);
  const displayText = isExpanded ? text : text.substring(0, maxLength) + '...';
  const buttonText = isExpanded ? 'Show less' : 'Show more';
  
  return `
    <div class="message-content-truncated" id="content-${messageId}">
      ${escapeHtml(displayText)}
      <button class="show-more-btn" onclick="toggleMessage('${messageId}', '${escapeHtml(text).replace(/'/g, "\\'")}', ${maxLength})">
        ${buttonText}
      </button>
    </div>
  `;
}

function toggleMessage(messageId, fullText, maxLength) {
  const contentEl = document.getElementById(`content-${messageId}`);
  const isExpanded = expandedMessages.has(messageId);
  
  if (isExpanded) {
    expandedMessages.delete(messageId);
    const truncated = fullText.substring(0, maxLength) + '...';
    contentEl.innerHTML = `${truncated}<button class="show-more-btn" onclick="toggleMessage('${messageId}', '${fullText.replace(/'/g, "\\'")}', ${maxLength})">Show more</button>`;
  } else {
    expandedMessages.add(messageId);
    contentEl.innerHTML = `${fullText}<button class="show-more-btn" onclick="toggleMessage('${messageId}', '${fullText.replace(/'/g, "\\'")}', ${maxLength})">Show less</button>`;
  }
}

// ========== ANALYTICS VIEW ==========

async function renderAnalytics(container) {
  try {
    const [analyticsRes, kpisRes] = await Promise.all([
      fetch(`${API_BASE}/api/analytics?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/kpis?_t=${Date.now()}`)
    ]);
    
    const data = await analyticsRes.json();
    const kpis = await kpisRes.json();
    
    let html = '<div class="analytics-container">';
    
    // KPI Cards at the top
    html += '<div class="kpi-cards">';
    
    // Revenue Progress
    const revenuePercent = Math.min(100, Math.round((kpis.revenue / kpis.target) * 100));
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">💰 Revenue Progress</div>
        <div class="kpi-card-value">€${kpis.revenue.toLocaleString()}</div>
        <div class="kpi-card-subtitle">Target: €${kpis.target.toLocaleString()}</div>
        <div class="kpi-progress-bar">
          <div class="kpi-progress-fill ${revenuePercent >= 50 ? 'success' : revenuePercent >= 20 ? 'warning' : ''}" style="width: ${revenuePercent}%"></div>
        </div>
      </div>
    `;
    
    // Tasks This Week
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">✅ Tasks This Week</div>
        <div class="kpi-card-value">${kpis.tasksThisWeek}</div>
        <div class="kpi-card-subtitle">Completed tasks</div>
      </div>
    `;
    
    // Active Agents
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">🤖 Active Agents</div>
        <div class="kpi-card-value">${kpis.activeAgents}</div>
        <div class="kpi-card-subtitle">In last 24 hours</div>
      </div>
    `;
    
    // Leads Found
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">🔍 Leads Found</div>
        <div class="kpi-card-value">${kpis.leadsFound}</div>
        <div class="kpi-card-subtitle">Scout reports this week</div>
      </div>
    `;
    
    html += '</div>'; // End KPI cards
    
    // Analytics Grid
    html += '<div class="analytics-grid">';
    
    // Sessions Today/This Week
    html += `
      <div class="analytics-card">
        <div class="analytics-card-header">
          <span class="analytics-card-icon">🗓️</span>
          Sessions
        </div>
        <div class="sessions-stats">
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent dev"></span> Dev</span>
            <span class="sessions-stat-value">${data.sessionsToday.dev || 0} <small style="color: var(--text-muted); font-size: 0.7rem;">today</small> / ${data.sessionsThisWeek.dev || 0} <small style="color: var(--text-muted); font-size: 0.7rem;">week</small></span>
          </div>
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent scout"></span> Scout</span>
            <span class="sessions-stat-value">${data.sessionsToday.scout || 0} <small style="color: var(--text-muted); font-size: 0.7rem;">today</small> / ${data.sessionsThisWeek.scout || 0} <small style="color: var(--text-muted); font-size: 0.7rem;">week</small></span>
          </div>
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent content"></span> Content</span>
            <span class="sessions-stat-value">${data.sessionsToday.content || 0} <small style="color: var(--text-muted); font-size: 0.7rem;">today</small> / ${data.sessionsThisWeek.content || 0} <small style="color: var(--text-muted); font-size: 0.7rem;">week</small></span>
          </div>
        </div>
      </div>
    `;
    
    // Tokens
    const totalTokens = (data.totalTokens.dev || 0) + (data.totalTokens.scout || 0) + (data.totalTokens.content || 0);
    const maxTokens = Math.max(data.totalTokens.dev || 1, data.totalTokens.scout || 1, data.totalTokens.content || 1);
    
    html += `
      <div class="analytics-card">
        <div class="analytics-card-header">
          <span class="analytics-card-icon">🪙</span>
          Estimated Tokens
        </div>
        <div class="tokens-stats">
          <div class="tokens-total">
            <div class="tokens-total-value">${totalTokens.toLocaleString()}</div>
            <div class="tokens-total-label">Total Tokens (~${Math.round(totalTokens / 4).toLocaleString()} chars)</div>
          </div>
          <div class="tokens-breakdown">
            <div class="token-bar-row">
              <span class="token-bar-label">Dev</span>
              <div class="token-bar">
                <div class="token-bar-fill dev" style="width: ${((data.totalTokens.dev || 0) / maxTokens * 100)}%">
                  <span class="token-bar-value">${((data.totalTokens.dev || 0) / 1000).toFixed(1)}k</span>
                </div>
              </div>
            </div>
            <div class="token-bar-row">
              <span class="token-bar-label">Scout</span>
              <div class="token-bar">
                <div class="token-bar-fill scout" style="width: ${((data.totalTokens.scout || 0) / maxTokens * 100)}%">
                  <span class="token-bar-value">${((data.totalTokens.scout || 0) / 1000).toFixed(1)}k</span>
                </div>
              </div>
            </div>
            <div class="token-bar-row">
              <span class="token-bar-label">Content</span>
              <div class="token-bar">
                <div class="token-bar-fill content" style="width: ${((data.totalTokens.content || 0) / maxTokens * 100)}%">
                  <span class="token-bar-value">${((data.totalTokens.content || 0) / 1000).toFixed(1)}k</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    
    // Tasks per day chart
    const maxTasks = Math.max(...data.tasksPerDay.map(d => d.count), 1);
    
    html += `
      <div class="analytics-card">
        <div class="analytics-card-header">
          <span class="analytics-card-icon">📈</span>
          Tasks Completed (Last 7 Days)
        </div>
        <div class="tasks-chart">
          ${data.tasksPerDay.map(day => `
            <div class="chart-bar-wrapper">
              <div class="chart-bar" style="height: ${(day.count / maxTasks * 100)}%">
                ${day.count > 0 ? `<span class="chart-bar-value">${day.count}</span>` : ''}
              </div>
              <span class="chart-bar-label">${day.day}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    
    html += '</div>'; // End analytics-grid
    
    // Agent Comparison Table
    html += `
      <div class="comparison-table-wrapper">
        <table class="comparison-table">
          <thead>
            <tr>
              <th>Agent</th>
              <th>Sessions</th>
              <th>Avg Runtime</th>
              <th>Success Rate</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            ${data.agentComparison.map(agent => {
              const scoreClass = agent.score >= 80 ? 'high' : agent.score >= 50 ? 'medium' : 'low';
              return `
                <tr>
                  <td>
                    <div class="comparison-agent">
                      <span class="comparison-agent-emoji">${getAgentEmoji(agent.agent)}</span>
                      <span>${agent.agent.charAt(0).toUpperCase() + agent.agent.slice(1)}</span>
                    </div>
                  </td>
                  <td>${agent.sessions}</td>
                  <td>${formatDuration(agent.avgRuntime)}</td>
                  <td>${agent.successRate}%</td>
                  <td>
                    <div class="comparison-score">
                      <span class="comparison-score-value ${scoreClass}">${agent.score}</span>
                      <div class="comparison-score-bar">
                        <div class="comparison-score-fill ${scoreClass}" style="width: ${agent.score}%"></div>
                      </div>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    
    html += '</div>'; // End analytics-container
    
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div class="error-state">Error loading analytics: ${err.message}</div>`;
  }
}

// ========== HELPER FUNCTIONS ==========

function getAgentColorClass(agent) {
  const colorClasses = {
    'rawy': 'agent-rawy',
    'dev': 'agent-dev',
    'scout': 'agent-scout',
    'content': 'agent-content',
    'main': 'agent-rawy'
  };
  return colorClasses[agent?.toLowerCase()] || 'agent-default';
}

function extractFileMentions(text) {
  const files = [];
  const fileRegex = /(?:\/|\s|^)([\w\-\.\/]+\.(?:js|ts|json|md|css|html|py|txt|yml|yaml|sh|jsx|tsx|vue))(?=\s|$|["'\n])/gi;
  let match;
  while ((match = fileRegex.exec(text)) !== null) {
    const file = match[1].split('/').pop();
    if (!files.includes(file)) files.push(file);
  }
  return files.slice(0, 3);
}

function getAgentEmoji(agent) {
  const emojis = {
    dev: '💻',
    scout: '🔍',
    content: '✍️',
    rawy: '⚙️',
    marco: '👔',
    unassigned: '❓',
    main: '⚙️',
    ops: '⚙️'
  };
  return emojis[agent?.toLowerCase()] || '👤';
}

function formatStatus(status) {
  return status.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatTime(isoStr) {
  if (!isoStr) return '--:--';
  const date = new Date(isoStr);
  return date.toLocaleTimeString('en-US', { 
    hour: '2-digit', 
    minute: '2-digit',
    hour12: false
  });
}

function formatDateTime(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  return date.toLocaleString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit' 
  });
}

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderEmptyState(message, icon) {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">${icon}</div>
      <h3>${message}</h3>
      <p>Check back later for updates</p>
    </div>
  `;
}

function updateLastUpdated() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });
  const el = document.getElementById('last-updated-top');
  if (el) el.textContent = `Updated: ${timeStr}`;
}

// Auto-refresh
function startAutoRefresh() {
  if (refreshInterval) clearInterval(refreshInterval);
  if (countdownInterval) clearInterval(countdownInterval);
  
  refreshInterval = setInterval(() => {
    console.log('[Auto-refresh] Reloading view:', currentView);
    loadView(currentView, true);
    resetCountdown();
  }, 60000);
  
  countdownInterval = setInterval(() => {
    countdownValue--;
    if (countdownValue <= 0) {
      countdownValue = 60;
    }
    const countdownEl = document.getElementById('countdown');
    if (countdownEl) {
      countdownEl.textContent = countdownValue;
    }
  }, 1000);
}

function resetCountdown() {
  countdownValue = 60;
  const countdownEl = document.getElementById('countdown');
  if (countdownEl) {
    countdownEl.textContent = countdownValue;
  }
}

// Render Agent Status Panel
async function renderAgentStatusPanel() {
  try {
    const response = await fetch(`${API_BASE}/api/agent-status?_t=${Date.now()}`);
    const statuses = await response.json();
    
    const existingPanel = document.getElementById('agent-status-panel');
    if (existingPanel) {
      existingPanel.innerHTML = '';
    } else {
      return;
    }
    
    let html = '<div class="agent-status-cards">';
    
    const agents = ['dev', 'scout', 'content', 'ops'];
    agents.forEach(agent => {
      const status = statuses[agent] || { status: 'error', lastActiveMinutes: null };
      const statusColor = status.status === 'working' ? 'yellow' : status.status === 'error' ? 'red' : 'green';
      const agentEmoji = getAgentEmoji(agent);
      
      let lastActiveText = 'Never';
      if (status.lastActiveMinutes !== null) {
        if (status.lastActiveMinutes < 1) {
          lastActiveText = 'Just now';
        } else if (status.lastActiveMinutes < 60) {
          lastActiveText = `${status.lastActiveMinutes}m ago`;
        } else {
          const hours = Math.floor(status.lastActiveMinutes / 60);
          lastActiveText = `${hours}h ago`;
        }
      }
      
      html += `
        <div class="agent-status-card" data-agent="${agent}">
          <div class="agent-status-indicator ${statusColor}"></div>
          <div class="agent-status-info">
            <span class="agent-status-name">${agentEmoji} ${agent.charAt(0).toUpperCase() + agent.slice(1)}</span>
            <span class="agent-status-text">${status.status}</span>
            <span class="agent-status-time">Last active: ${lastActiveText}</span>
          </div>
        </div>
      `;
    });
    
    html += '</div>';
    existingPanel.innerHTML = html;
  } catch (err) {
    console.error('Failed to load agent status:', err);
  }
}

// Update task status
async function updateTaskStatus(taskId, status) {
  try {
    const response = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status })
    });
    
    if (response.ok) {
      loadView(currentView, true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error updating task: ${err.message}`);
  }
}

// Show New Task Modal
function showNewTaskModal() {
  const existingModal = document.getElementById('new-task-modal');
  if (existingModal) existingModal.remove();
  
  const modal = document.createElement('div');
  modal.id = 'new-task-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h3>Create New Task</h3>
        <button class="modal-close" onclick="closeNewTaskModal()">×</button>
      </div>
      <form id="new-task-form" onsubmit="submitNewTask(event)">
        <div class="form-group">
          <label>Title *</label>
          <input type="text" name="title" required placeholder="Enter task title...">
        </div>
        <div class="form-group">
          <label>Description</label>
          <textarea name="description" rows="3" placeholder="Enter task description..."></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Assignee *</label>
            <select name="assignee" required>
              <option value="">Select assignee...</option>
              <option value="dev">💻 Dev</option>
              <option value="scout">🔍 Scout</option>
              <option value="content">✍️ Content</option>
            </select>
          </div>
          <div class="form-group">
            <label>Priority *</label>
            <select name="priority" required>
              <option value="high">High</option>
              <option value="medium" selected>Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn" onclick="closeNewTaskModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Create Task</button>
        </div>
      </form>
    </div>
  `;
  
  document.body.appendChild(modal);
}

function closeNewTaskModal() {
  const modal = document.getElementById('new-task-modal');
  if (modal) modal.remove();
}

async function submitNewTask(event) {
  event.preventDefault();
  
  const form = event.target;
  const formData = new FormData(form);
  
  const taskData = {
    title: formData.get('title'),
    description: formData.get('description'),
    assignee: formData.get('assignee'),
    priority: formData.get('priority')
  };
  
  try {
    const response = await fetch(`${API_BASE}/api/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(taskData)
    });
    
    if (response.ok) {
      closeNewTaskModal();
      loadView('tasks', true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error creating task: ${err.message}`);
  }
}
