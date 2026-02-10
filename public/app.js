// Raw Studio CEO Dashboard - Main App

const API_BASE = '';
let currentView = 'tasks';
let refreshInterval;
let countdownInterval;
let countdownValue = 60;
let currentChatFilter = 'all';
let expandedMessages = new Set();
let strategyEditMode = false;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  loadView('tasks');
  startAutoRefresh();
  createMobileMenuToggle();
  updateApprovalBadge();
});

// Navigation
function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const view = item.dataset.view;
      setActiveNav(item);
      loadView(view);
    });
  });
  
  document.getElementById('btn-refresh').addEventListener('click', () => {
    loadView(currentView, true);
    resetCountdown();
  });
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
    tasks: 'Task Board',
    activity: 'Agent Activity',
    'team-chat': 'Team Chat',
    analytics: 'Analytics',
    strategy: 'Strategy',
    approvals: 'Approval Queue'
  };
  title.textContent = titles[view] || 'Dashboard';
  
  if (!force || content.children.length === 0) {
    content.innerHTML = '<div class="loading"><span class="spinner">⟳</span> Loading...</div>';
  }
  
  await renderAgentStatusPanel();
  await updateApprovalBadge();
  
  try {
    switch(view) {
      case 'tasks':
        await renderTasks(content);
        break;
      case 'activity':
        await renderActivity(content);
        break;
      case 'team-chat':
        await renderTeamChat(content);
        break;
      case 'analytics':
        await renderAnalytics(content);
        break;
      case 'strategy':
        await renderStrategy(content);
        break;
      case 'approvals':
        await renderApprovals(content);
        break;
    }
    updateLastUpdated();
  } catch (err) {
    content.innerHTML = `<div class="error-state">Error loading ${view}: ${err.message}</div>`;
  }
}

// Update approval badge in sidebar
async function updateApprovalBadge() {
  try {
    const response = await fetch(`${API_BASE}/api/approvals/count?_t=${Date.now()}`);
    const data = await response.json();
    const badge = document.getElementById('approval-count');
    if (badge) {
      badge.textContent = data.count;
      badge.style.display = data.count > 0 ? 'inline-block' : 'none';
    }
  } catch (err) {
    console.error('Failed to update approval badge:', err);
  }
}

// Task Board
async function renderTasks(container) {
  const response = await fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`);
  const data = await response.json();
  
  if (!data.tasks || data.tasks.length === 0) {
    container.innerHTML = renderEmptyState('No tasks found', '📋');
    return;
  }
  
  const byAssignee = {};
  data.tasks.forEach(task => {
    const assignee = task.assignee || 'unassigned';
    if (!byAssignee[assignee]) byAssignee[assignee] = [];
    byAssignee[assignee].push(task);
  });
  
  let html = '';
  
  html += `
    <div class="task-actions">
      <button class="btn btn-primary" onclick="showNewTaskModal()">+ New Task</button>
    </div>
  `;
  
  const assigneeOrder = ['dev', 'scout', 'content', 'rawy', 'marco', 'unassigned'];
  
  assigneeOrder.forEach(assignee => {
    if (!byAssignee[assignee]) return;
    const tasks = byAssignee[assignee];
    
    html += `
      <div class="task-section">
        <h3 class="task-section-title">
          ${getAgentEmoji(assignee)} ${assignee.charAt(0).toUpperCase() + assignee.slice(1)}
          <span class="count">${tasks.length}</span>
        </h3>
        <div class="task-grid">
          ${tasks.map(task => renderTaskCard(task, data.statusOptions)).join('')}
        </div>
      </div>
    `;
  });
  
  container.innerHTML = html;
}

function renderTaskCard(task, statusOptions) {
  const priorityClass = task.priority || 'medium';
  const statusClass = task.status.replace(/\s+/g, '-');
  
  const statusButtons = [];
  if (task.status !== 'in-progress') {
    statusButtons.push(`<button class="btn-status btn-start" onclick="updateTaskStatus('${task.id}', 'in-progress')">▶ Start</button>`);
  }
  if (task.status !== 'done') {
    statusButtons.push(`<button class="btn-status btn-done" onclick="updateTaskStatus('${task.id}', 'done')">✓ Done</button>`);
  }
  if (task.status !== 'needs-approval') {
    statusButtons.push(`<button class="btn-status btn-approval" onclick="updateTaskStatus('${task.id}', 'needs-approval')">👁 Needs Approval</button>`);
  }
  
  return `
    <div class="task-card" data-task-id="${task.id}">
      <div class="task-header">
        <span class="task-id">${task.id}</span>
        <span class="task-priority ${priorityClass}">${task.priority}</span>
      </div>
      <h4 class="task-title">${escapeHtml(task.title)}</h4>
      <span class="task-status ${statusClass}">${formatStatus(task.status)}</span>
      <div class="task-meta">
        ${task.deadline ? `<span class="task-meta-item">📅 ${formatDate(task.deadline)}</span>` : ''}
        ${task.created ? `<span class="task-meta-item">🕐 ${formatDate(task.created)}</span>` : ''}
      </div>
      ${task.description ? `<p class="task-description">${escapeHtml(task.description)}</p>` : ''}
      <div class="task-actions-row">
        ${statusButtons.join('')}
      </div>
    </div>
  `;
}

// Agent Activity
async function renderActivity(container) {
  const [activityResponse, statsResponse] = await Promise.all([
    fetch(`${API_BASE}/api/agent-activity?_t=${Date.now()}`),
    fetch(`${API_BASE}/api/agent-stats?_t=${Date.now()}`)
  ]);
  
  const activities = await activityResponse.json();
  const stats = await statsResponse.json();
  
  let html = '';
  
  html += '<div class="agent-stats-section">';
  html += '<h3 class="task-section-title">📊 Agent Performance</h3>';
  html += '<div class="agent-stats-grid">';
  
  const agents = ['dev', 'scout', 'content'];
  agents.forEach(agent => {
    const agentStats = stats[agent] || { tasksCompleted: 0, avgRuntime: 0, successRate: 0, score: 0 };
    const scoreColor = agentStats.score >= 80 ? 'green' : agentStats.score >= 50 ? 'yellow' : 'red';
    
    html += `
      <div class="agent-stats-card ${agent}">
        <div class="agent-stats-header">
          <span class="agent-stats-emoji">${getAgentEmoji(agent)}</span>
          <span class="agent-stats-name">${agent.charAt(0).toUpperCase() + agent.slice(1)}</span>
        </div>
        <div class="agent-stats-score ${scoreColor}">
          <span class="score-value">${agentStats.score}</span>
          <span class="score-label">Score</span>
        </div>
        <div class="agent-stats-bar">
          <div class="progress-bar">
            <div class="progress-fill ${scoreColor}" style="width: ${agentStats.score}%"></div>
          </div>
        </div>
        <div class="agent-stats-details">
          <div class="stat-item">
            <span class="stat-value">${agentStats.tasksCompleted}</span>
            <span class="stat-label">Tasks</span>
          </div>
          <div class="stat-item">
            <span class="stat-value">${formatDuration(agentStats.avgRuntime)}</span>
            <span class="stat-label">Avg Time</span>
          </div>
          <div class="stat-item">
            <span class="stat-value">${agentStats.successRate}%</span>
            <span class="stat-label">Success</span>
          </div>
        </div>
      </div>
    `;
  });
  
  html += '</div></div>';
  
  if (activities.length === 0) {
    html += renderEmptyState('No activity logs found', '🤖');
  } else {
    html += '<h3 class="task-section-title">📝 Recent Activity</h3>';
    html += '<div class="activity-timeline">';
    html += activities.map(activity => renderActivityItem(activity)).join('');
    html += '</div>';
  }
  
  container.innerHTML = html;
}

function renderActivityItem(activity) {
  const lines = activity.content.split('\n').filter(l => l.trim());
  const title = lines[0] || 'Activity Log';
  const preview = lines.slice(1, 5).join('\n');
  
  return `
    <div class="activity-item">
      <div class="activity-avatar ${activity.agent}">${getAgentEmoji(activity.agent)}</div>
      <div class="activity-content">
        <div class="activity-header">
          <span class="activity-agent">${activity.agent}</span>
          <time class="activity-date">${formatDateTime(activity.lastModified)}</time>
        </div>
        <div class="activity-body">
          <h3>${escapeHtml(title.replace(/^#+\s*/, ''))}</h3>
          <pre style="white-space: pre-wrap; font-family: inherit;">${escapeHtml(preview)}${lines.length > 5 ? '\n...' : ''}</pre>
        </div>
      </div>
    </div>
  `;
}

// Strategy View with KPIs and Edit functionality
async function renderStrategy(container) {
  try {
    // Load both strategy and KPIs
    const [strategyResponse, kpisResponse] = await Promise.all([
      fetch(`${API_BASE}/api/strategy/html?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/kpis?_t=${Date.now()}`)
    ]);
    
    const strategyData = await strategyResponse.json();
    const kpis = await kpisResponse.json();
    
    let html = '<div class="strategy-container">';
    
    // KPI Cards
    html += '<div class="strategy-kpi-cards">';
    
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
    
    // Strategy content with edit button
    html += '<div class="strategy-content-wrapper">';
    
    if (strategyEditMode) {
      // Edit mode
      html += `
        <form class="strategy-edit-form" onsubmit="saveStrategy(event)">
          <textarea class="strategy-textarea" id="strategy-textarea">${escapeHtml(strategyData.content)}</textarea>
          <div class="strategy-edit-actions">
            <button type="button" class="btn" onclick="cancelStrategyEdit()">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
      `;
    } else {
      // View mode
      html += `<button class="btn strategy-edit-btn" onclick="enableStrategyEdit()">✏️ Edit</button>`;
      html += `<div class="strategy-content">${strategyData.html}</div>`;
    }
    
    html += '</div>'; // End strategy content wrapper
    html += '</div>'; // End strategy container
    
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div class="error-state">Error loading strategy: ${err.message}</div>`;
  }
}

function enableStrategyEdit() {
  strategyEditMode = true;
  loadView('strategy', true);
}

function cancelStrategyEdit() {
  strategyEditMode = false;
  loadView('strategy', true);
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
      loadView('strategy', true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error saving strategy: ${err.message}`);
  }
}

// Approvals Queue
async function renderApprovals(container) {
  const response = await fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`);
  const data = await response.json();
  
  const approvals = data.tasks.filter(t => t.status === 'needs-approval');
  
  if (approvals.length === 0) {
    container.innerHTML = renderEmptyState('No items waiting for approval', '✅');
    return;
  }
  
  let html = '';
  
  html += `
    <div class="task-section">
      <h3 class="task-section-title">
        🚨 Needs Your Approval
        <span class="count">${approvals.length}</span>
      </h3>
      <div class="task-grid">
        ${approvals.map(task => renderApprovalCard(task)).join('')}
      </div>
    </div>
  `;
  
  container.innerHTML = html;
}

function renderApprovalCard(task) {
  const priorityClass = task.priority || 'medium';
  
  return `
    <div class="task-card approval-card" data-task-id="${task.id}">
      <div class="task-header">
        <span class="task-id">${task.id}</span>
        <span class="task-priority ${priorityClass}">${task.priority}</span>
      </div>
      <h4 class="task-title">${escapeHtml(task.title)}</h4>
      <span class="task-status needs-approval">Needs Approval</span>
      <div class="task-meta">
        ${task.assignee ? `<span class="task-meta-item">👤 ${task.assignee}</span>` : ''}
        ${task.created ? `<span class="task-meta-item">🕐 ${formatDate(task.created)}</span>` : ''}
      </div>
      ${task.description ? `<p class="task-description">${escapeHtml(task.description)}</p>` : ''}
      <div class="approval-actions">
        <button class="btn-approve" onclick="updateTaskStatus('${task.id}', 'approved')">✅ Approve</button>
        <button class="btn-reject" onclick="updateTaskStatus('${task.id}', 'rejected')">❌ Reject</button>
        <button class="btn-revise" onclick="updateTaskStatus('${task.id}', 'queued')">✏️ Revise</button>
      </div>
    </div>
  `;
}

// Team Chat View with Filters and Expandable Messages
async function renderTeamChat(container) {
  const response = await fetch(`${API_BASE}/api/team-chat?agent=${currentChatFilter}&_t=${Date.now()}`);
  const sessions = await response.json();

  // Filter buttons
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

// Analytics View
async function renderAnalytics(container) {
  try {
    const response = await fetch(`${API_BASE}/api/analytics?_t=${Date.now()}`);
    const data = await response.json();
    
    let html = '<div class="analytics-container">';
    
    // Top row: Sessions, Tokens, Tasks Chart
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

// Helper Functions
function getAgentColorClass(agent) {
  const colorClasses = {
    'rawy': 'agent-rawy',
    'dev': 'agent-dev',
    'scout': 'agent-scout',
    'content': 'agent-content',
    'main': 'agent-rawy'
  };
  return colorClasses[agent.toLowerCase()] || 'agent-default';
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
    main: '⚙️'
  };
  return emojis[agent.toLowerCase()] || '👤';
}

function getAgentColor(agent) {
  const colors = {
    dev: '#58a6ff',
    scout: '#238636',
    content: '#9e8c3c',
    rawy: '#a371f7',
    marco: '#f0883e',
    main: '#a371f7'
  };
  return colors[agent.toLowerCase()] || '#8b949e';
}

function formatStatus(status) {
  return status.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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
  document.getElementById('last-updated').textContent = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });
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
    if (existingPanel) existingPanel.remove();
    
    const panel = document.createElement('div');
    panel.id = 'agent-status-panel';
    panel.className = 'agent-status-panel';
    
    let html = '<div class="agent-status-cards">';
    
    const agents = ['dev', 'scout', 'content'];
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
        <div class="agent-status-card ${agent}">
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
    panel.innerHTML = html;
    
    const main = document.querySelector('.main-content');
    if (main && main.parentNode) {
      main.parentNode.insertBefore(panel, main);
    }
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
        <button class="modal-close" onclick="closeNewTaskModal()">&times;</button>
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
