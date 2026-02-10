// Raw Studio Mission Control - Main App

const API_BASE = '';
let currentFilter = 'all';
let expandedItemId = null;
let expandedAgentName = null;
let timelineData = [];
let agentsData = {};
let inboxData = [];
let agentDetailsData = {};

// Incremental update tracking
const lastKnownState = {
  timeline: null,
  agents: null,
  inbox: null
};

// Polling intervals
let timelineInterval;
let agentsInterval;
let inboxInterval;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initFilters();
  initPanelState();
  initPolling();
  loadAllData();
});

// ===========================================
// PANEL COLLAPSE (localStorage)
// ===========================================

function initPanelState() {
  const leftCollapsed = localStorage.getItem('dashboard-panel-left') === 'true';
  const rightCollapsed = localStorage.getItem('dashboard-panel-right') === 'true';

  if (leftCollapsed) {
    document.getElementById('panel-agents').classList.add('collapsed');
    document.getElementById('collapse-agents').textContent = '»';
  }
  if (rightCollapsed) {
    document.getElementById('panel-inbox').classList.add('collapsed');
    document.getElementById('collapse-inbox').textContent = '«';
  }
}

function togglePanel(side) {
  const panel = document.getElementById(`panel-${side}`);
  const btn = document.getElementById(`collapse-${side}`);
  const isCollapsed = panel.classList.toggle('collapsed');

  if (side === 'agents') {
    btn.textContent = isCollapsed ? '»' : '«';
    localStorage.setItem('dashboard-panel-left', isCollapsed);
  } else {
    btn.textContent = isCollapsed ? '«' : '»';
    localStorage.setItem('dashboard-panel-right', isCollapsed);
  }
}

function initFilters() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      loadTimeline(true);
    });
  });
}

// ===========================================
// POLLING
// ===========================================

function initPolling() {
  // Timeline: every 30 seconds
  timelineInterval = setInterval(() => loadTimeline(false), 30000);

  // Agents: every 15 seconds
  agentsInterval = setInterval(() => loadAgents(false), 15000);

  // Inbox: every 30 seconds
  inboxInterval = setInterval(() => loadInbox(false), 30000);
}

// ===========================================
// DATA LOADING
// ===========================================

async function loadAllData() {
  await Promise.all([
    loadAgents(true),
    loadTimeline(true),
    loadInbox(true)
  ]);
}

// ===========================================
// AGENTS PANEL (Left)
// ===========================================

async function loadAgents(force = false) {
  try {
    const response = await fetch(`${API_BASE}/api/agent-status?_t=${Date.now()}`);
    const data = await response.json();

    // Check if changed
    const dataHash = JSON.stringify(data);
    if (!force && lastKnownState.agents === dataHash) return;
    lastKnownState.agents = dataHash;

    agentsData = data;
    renderAgents();
    updateSystemStatus(data);
  } catch (err) {
    console.error('Failed to load agents:', err);
  }
}

function renderAgents() {
  const container = document.getElementById('agents-list');
  const teamAgents = ['dev', 'scout', 'content', 'ops', 'atlas', 'ledger'];
  const agentEmojis = { dev: '💻', scout: '🔍', content: '✍️', ops: '🔧', atlas: '🌍', ledger: '💰', rawy: '🎬' };
  const agentRoles = { dev: 'Dev', scout: 'Scout', content: 'Content', ops: 'Ops', atlas: 'Atlas', ledger: 'Ledger', rawy: 'COO' };

  let html = '';

  // Render Rawy (Manager) at the top
  const rawyStatus = agentsData['rawy'] || { status: 'idle', lastActiveMinutes: null };
  const rawyStatusInfo = getStatusInfo(rawyStatus.status);
  html += `
    <div class="agent-card manager" data-agent="rawy" onclick="showAgentDetailModal('rawy')">
      <div class="agent-card-main">
        <div class="agent-avatar rawy">${agentEmojis['rawy']}</div>
        <div class="agent-info">
          <div class="agent-name">Rawy</div>
          <div class="agent-role">${agentRoles['rawy']}</div>
          <div class="agent-status-row">
            <span class="agent-status-badge ${rawyStatusInfo.class}">${rawyStatusInfo.label}</span>
          </div>
          <div class="agent-time">${formatLastActive(rawyStatus.lastActiveMinutes)}</div>
        </div>
      </div>
    </div>
  `;

  // Separator with TEAM label
  html += `
    <div class="team-separator">
      <div class="team-separator-line"></div>
      <span class="team-separator-label">TEAM</span>
      <div class="team-separator-line"></div>
    </div>
  `;

  // Render team agents
  for (const agent of teamAgents) {
    const status = agentsData[agent] || { status: 'idle', lastActiveMinutes: null };
    const statusInfo = getStatusInfo(status.status);
    const collabInfo = getAgentCollabInfo(agent);

    html += `
      <div class="agent-card" data-agent="${agent}" onclick="showAgentDetailModal('${agent}')">
        <div class="agent-card-main">
          <div class="agent-avatar ${agent}">${agentEmojis[agent]}</div>
          <div class="agent-info">
            <div class="agent-name">${agent}</div>
            <div class="agent-status-row">
              <span class="agent-status-badge ${statusInfo.class}">${statusInfo.label}</span>
            </div>
            ${collabInfo ? `<div class="agent-collab-info">${collabInfo}</div>` : ''}
            <div class="agent-time">${formatLastActive(status.lastActiveMinutes)}</div>
          </div>
        </div>
      </div>
    `;
  }

  container.innerHTML = html;
}

async function showAgentDetailModal(agent) {
  const overlay = document.getElementById('expanded-overlay');
  const content = document.getElementById('expanded-content');
  const agentEmojis = { dev: '💻', scout: '🔍', content: '✍️', ops: '🔧', atlas: '🌍', ledger: '💰', rawy: '🎬' };
  const agentRoles = { dev: 'Developer', scout: 'Scout', content: 'Content Creator', ops: 'Operations', atlas: 'Atlas', ledger: 'Ledger', rawy: 'COO' };
  const status = agentsData[agent] || { status: 'idle', lastActiveMinutes: null };
  const statusInfo = getStatusInfo(status.status);

  overlay.style.display = 'flex';
  content.innerHTML = '<div class="loading-state">Loading...</div>';

  // Fetch agent details if not already loaded
  if (!agentDetailsData[agent]) {
    try {
      const response = await fetch(`${API_BASE}/api/agents/${agent}/details?_t=${Date.now()}`);
      const data = await response.json();
      agentDetailsData[agent] = data;
    } catch (err) {
      console.error('Failed to load agent details:', err);
      content.innerHTML = `<div class="error-state">Error loading agent details: ${err.message}</div>`;
      return;
    }
  }

  const details = agentDetailsData[agent];

  let html = `
    <div class="expanded-card agent-detail-modal">
      <div class="agent-detail-header">
        <div class="agent-detail-header-border ${agent}"></div>
        <div class="agent-detail-identity">
          <div class="agent-detail-emoji">${agentEmojis[agent]}</div>
          <h2 class="agent-detail-name agent-${agent}">${agent}</h2>
        </div>
        <div class="agent-detail-meta-row">
          <span class="agent-detail-status-badge ${statusInfo.class}">${statusInfo.label}</span>
          <span class="agent-detail-role">${agentRoles[agent]}</span>
          <span class="agent-detail-last-active">Last active: ${formatLastActive(status.lastActiveMinutes)}</span>
        </div>
      </div>
      <div class="agent-detail-body">
  `;

  // Tasks Section
  html += `
    <div class="agent-detail-section">
      <div class="agent-detail-section-header ${agent}">
        <span>📋</span>
        <span>Tasks (${details.tasks.length})</span>
      </div>
  `;
  if (details.tasks.length === 0) {
    html += '<div class="agent-detail-empty">No tasks assigned</div>';
  } else {
    html += '<div class="agent-detail-task-list">';
    for (const task of details.tasks) {
      const statusDotClass = task.status === 'done' ? 'done' : task.status === 'in-progress' ? 'in-progress' : 'queued';
      html += `
        <div class="agent-detail-task-card clickable" onclick="handleTaskClick('${task.id}')">
          <div class="agent-detail-task-dot ${statusDotClass}"></div>
          <div class="agent-detail-task-content">
            <div class="agent-detail-task-title">${escapeHtml(task.title)}</div>
            <div class="agent-detail-task-meta">
              <span class="agent-detail-task-id">${task.id}</span>
              <span class="agent-detail-task-status ${statusDotClass}">${formatStatus(task.status)}</span>
            </div>
          </div>
        </div>
      `;
    }
    html += '</div>';
  }
  html += '</div>';

  // Initiated Collabs Section
  html += `
    <div class="agent-detail-section">
      <div class="agent-detail-section-header ${agent}">
        <span>💬</span>
        <span>Collaborations Started (${details.collabs.initiated.length})</span>
      </div>
  `;
  if (details.collabs.initiated.length === 0) {
    html += '<div class="agent-detail-empty">No collaborations started</div>';
  } else {
    html += '<div class="agent-detail-collab-list">';
    for (const collab of details.collabs.initiated) {
      html += `
        <div class="agent-detail-collab-card ${collab.tagged}">
          <div class="agent-detail-collab-topic">"${escapeHtml(collab.topic)}"</div>
          <div class="agent-detail-collab-meta">
            <span class="agent-detail-collab-direction">
              <span class="agent-detail-collab-arrow ${collab.tagged}">→</span> ${collab.tagged}
            </span>
            <span class="agent-detail-collab-status ${collab.status}">${collab.status}</span>
            <span class="agent-detail-collab-exchanges">${collab.exchangesCount} exchanges</span>
          </div>
          ${renderCollabMessageBubbles(collab, agent)}
        </div>
      `;
    }
    html += '</div>';
  }
  html += '</div>';

  // Helped Collabs Section
  html += `
    <div class="agent-detail-section">
      <div class="agent-detail-section-header ${agent}">
        <span>🤝</span>
        <span>Helped Others (${details.collabs.helped.length})</span>
      </div>
  `;
  if (details.collabs.helped.length === 0) {
    html += '<div class="agent-detail-empty">No help given yet</div>';
  } else {
    html += '<div class="agent-detail-collab-list">';
    for (const collab of details.collabs.helped) {
      html += `
        <div class="agent-detail-collab-card ${collab.initiator}">
          <div class="agent-detail-collab-topic">"${escapeHtml(collab.topic)}"</div>
          <div class="agent-detail-collab-meta">
            <span class="agent-detail-collab-direction">
              <span class="agent-detail-collab-arrow ${collab.initiator}">←</span> ${collab.initiator}
            </span>
            <span class="agent-detail-collab-status ${collab.status}">${collab.status}</span>
            <span class="agent-detail-collab-exchanges">${collab.exchangesCount} exchanges</span>
          </div>
          ${renderCollabMessageBubbles(collab, agent)}
        </div>
      `;
    }
    html += '</div>';
  }
  html += '</div>';

  // Recent Activity Section
  if (details.lastActivity) {
    html += `
      <div class="agent-detail-section">
        <div class="agent-detail-section-header ${agent}">
          <span>🕐</span>
          <span>Recent Activity</span>
        </div>
        <div style="color: var(--text-secondary); font-size: 13px; padding: var(--spacing-sm) 0;">
          ${formatTimeAgo(details.lastActivity)}
        </div>
      </div>
    `;
  }

  html += '</div></div>';
  content.innerHTML = html;
}

function getStatusInfo(status) {
  const map = {
    working: { class: 'active', label: 'Active' },
    idle: { class: 'idle', label: 'Idle' },
    collab: { class: 'collab', label: 'Collaborating' },
    offline: { class: 'offline', label: 'Offline' },
    error: { class: 'offline', label: 'Error' }
  };
  return map[status] || map.idle;
}

function getAgentCollabInfo(agent) {
  // This would check active collabs - simplified for now
  return null;
}

function formatLastActive(minutes) {
  if (minutes === null) return 'Never active';
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

function updateSystemStatus(agentData) {
  const working = Object.values(agentData).filter(a => a.status === 'working').length;
  const dot = document.getElementById('system-status-dot');
  const text = document.getElementById('system-status-text');

  if (working > 0) {
    dot.className = 'status-dot green';
    text.textContent = `${working} Agent${working > 1 ? 's' : ''} Active`;
  } else {
    dot.className = 'status-dot yellow';
    text.textContent = 'All Systems Idle';
  }
}

// ===========================================
// TIMELINE PANEL (Center)
// ===========================================

async function loadTimeline(force = false) {
  try {
    const url = `${API_BASE}/api/timeline?filter=${currentFilter}&_t=${Date.now()}`;
    const response = await fetch(url);
    const data = await response.json();

    // Check if changed
    const dataHash = JSON.stringify(data.items);
    if (!force && lastKnownState.timeline === dataHash) return;
    lastKnownState.timeline = dataHash;

    timelineData = data.items || [];
    renderTimeline();
  } catch (err) {
    console.error('Failed to load timeline:', err);
  }
}

function renderTimeline() {
  const container = document.getElementById('timeline-list');

  if (timelineData.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📭</div>
        <div class="empty-state-text">No items in timeline</div>
      </div>
    `;
    return;
  }

  // Group items by date
  const groupedItems = groupTimelineByDate(timelineData);
  let html = '';

  for (const [dateKey, items] of Object.entries(groupedItems)) {
    const isToday = isDateToday(dateKey);
    const dateLabel = formatDateLabel(dateKey);
    const expandedClass = isToday ? 'expanded' : '';
    const chevron = isToday ? '▾' : '▸';

    html += `
      <div class="timeline-date-group ${expandedClass}" data-date="${dateKey}">
        <div class="timeline-date-header" onclick="toggleDateGroup('${dateKey}')">
          <span class="timeline-date-chevron">${chevron}</span>
          <span class="timeline-date-label">${dateLabel}</span>
          <span class="timeline-date-count">${items.length}</span>
        </div>
        <div class="timeline-date-content">
          ${items.map(item => renderTimelineCard(item)).join('')}
        </div>
      </div>
    `;
  }

  container.innerHTML = html;

  // Add click handlers to timeline cards
  document.querySelectorAll('.timeline-card').forEach(card => {
    card.addEventListener('click', () => {
      const itemId = card.dataset.id;
      const itemType = card.dataset.type;
      expandItem(itemId, itemType);
    });
  });
}

function groupTimelineByDate(items) {
  const groups = {};

  for (const item of items) {
    const dateKey = getDateKey(item.timestamp);
    if (!groups[dateKey]) {
      groups[dateKey] = [];
    }
    groups[dateKey].push(item);
  }

  // Sort date keys in descending order (newest first)
  const sortedKeys = Object.keys(groups).sort((a, b) => new Date(b) - new Date(a));

  // Create ordered object
  const orderedGroups = {};
  for (const key of sortedKeys) {
    orderedGroups[key] = groups[key];
  }

  return orderedGroups;
}

function getDateKey(timestamp) {
  const date = new Date(timestamp);
  return date.toISOString().split('T')[0]; // YYYY-MM-DD format
}

function isDateToday(dateKey) {
  const today = new Date().toISOString().split('T')[0];
  return dateKey === today;
}

function isDateYesterday(dateKey) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return dateKey === yesterday.toISOString().split('T')[0];
}

function formatDateLabel(dateKey) {
  if (isDateToday(dateKey)) return 'Today';
  if (isDateYesterday(dateKey)) return 'Yesterday';

  const date = new Date(dateKey);
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });
}

function toggleDateGroup(dateKey) {
  const group = document.querySelector(`.timeline-date-group[data-date="${dateKey}"]`);
  if (group) {
    group.classList.toggle('expanded');
    const chevron = group.querySelector('.timeline-date-chevron');
    chevron.textContent = group.classList.contains('expanded') ? '▾' : '▸';
  }
}

function renderTimelineCard(item) {
  const timeAgo = formatTimeAgo(item.timestamp);

  switch (item.type) {
    case 'task':
      return renderTaskCard(item, timeAgo);
    case 'collab':
      return renderCollabCard(item, timeAgo);
    case 'standup':
      return renderStandupCard(item, timeAgo);
    default:
      return '';
  }
}

function renderTaskCard(task, timeAgo) {
  const statusEmoji = task.status === 'done' ? '✓' :
                      task.status === 'needs-approval' ? '👁' :
                      task.status === 'in-progress' ? '▶' : '○';

  return `
    <div class="timeline-card task" data-id="${task.id}" data-type="task" data-task-id="${task.id}">
      <div class="timeline-card-header">
        <span class="timeline-card-type task">📋 Task</span>
        <span class="timeline-card-time">${timeAgo}</span>
      </div>
      <div class="timeline-card-title">${escapeHtml(task.title)}</div>
      <div class="timeline-card-footer">
        <span class="card-badge ${task.status}">${statusEmoji} ${formatStatus(task.status)}</span>
        <span class="timeline-card-agent agent-${task.assignee}">${getAgentEmoji(task.assignee)} ${task.assignee}</span>
        ${task.result ? `<span>• ${task.result.substring(0, 30)}${task.result.length > 30 ? '...' : ''}</span>` : ''}
      </div>
    </div>
  `;
}

function renderCollabCard(collab, timeAgo) {
  const statusClass = collab.status;
  const statusEmoji = collab.status === 'open' ? '🟢' :
                      collab.status === 'escalated' ? '⬆️' : '🔵';

  return `
    <div class="timeline-card collab" data-id="${collab.id}" data-type="collab">
      <div class="timeline-card-header">
        <span class="timeline-card-type collab">💬 Collab</span>
        <span class="timeline-card-time">${timeAgo}</span>
      </div>
      <div class="timeline-card-title">${escapeHtml(collab.topic)}</div>
      <div class="timeline-card-subtitle">"${escapeHtml(collab.lastMessage || 'No message')}"</div>
      <div class="timeline-card-footer">
        <span class="card-badge ${statusClass}">${statusEmoji} ${collab.status}</span>
        <span class="timeline-card-agents">
          <span class="timeline-card-agent agent-${collab.initiator}">${getAgentEmoji(collab.initiator)} ${collab.initiator}</span>
          <span class="timeline-card-arrow">→</span>
          <span class="timeline-card-agent agent-${collab.tagged}">${getAgentEmoji(collab.tagged)} ${collab.tagged}</span>
        </span>
        <span>Round ${collab.currentRound}/2</span>
      </div>
    </div>
  `;
}

function renderStandupCard(standup, timeAgo) {
  return `
    <div class="timeline-card standup" data-id="${standup.date}" data-type="standup">
      <div class="timeline-card-header">
        <span class="timeline-card-type standup">🤝 Standup</span>
        <span class="timeline-card-time">${timeAgo}</span>
      </div>
      <div class="timeline-card-title">${escapeHtml(standup.topic)}</div>
      <div class="timeline-card-footer">
        <span>${standup.participants.length} participants</span>
        <span>• ${standup.turnCount} turns</span>
        ${standup.actionItemCount > 0 ? `<span>• ${standup.actionItemCount} actions</span>` : ''}
      </div>
    </div>
  `;
}

// ===========================================
// INBOX PANEL (Right)
// ===========================================

async function loadInbox(force = false) {
  try {
    // Fetch tasks needing approval and escalated collabs
    const [tasksRes, collabsRes] = await Promise.all([
      fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/collabs?status=escalated&_t=${Date.now()}`)
    ]);

    const tasksData = await tasksRes.json();
    const collabsData = await collabsRes.json();

    const needsAttention = [
      ...(tasksData.tasks || []).filter(t => t.status === 'needs-approval').map(t => ({ ...t, itemType: 'approval' })),
      ...(collabsData.collabs || []).map(c => ({ ...c, itemType: 'escalated' }))
    ];

    // Check if changed
    const dataHash = JSON.stringify(needsAttention);
    if (!force && lastKnownState.inbox === dataHash) return;
    lastKnownState.inbox = dataHash;

    inboxData = needsAttention;
    renderInbox();
  } catch (err) {
    console.error('Failed to load inbox:', err);
  }
}

function renderInbox() {
  const container = document.getElementById('inbox-content');
  const countEl = document.getElementById('inbox-count');

  // Show count of items needing attention
  countEl.textContent = inboxData.length;
  countEl.style.display = inboxData.length > 0 ? 'inline-flex' : 'none';

  if (inboxData.length === 0) {
    container.innerHTML = `
      <div class="inbox-empty">
        Nothing needs your attention 👍
      </div>

      <div class="quick-actions">
        <div class="quick-actions-title">Quick Actions</div>
        <button class="btn btn-primary" onclick="showNewTaskModal()" style="width: 100%; margin-bottom: var(--spacing-sm);">
          + Spawn Task
        </button>
        <button class="btn btn-ghost" onclick="toggleStrategyPanel()" style="width: 100%;">
          📄 View Strategy
        </button>
      </div>
    `;
    return;
  }

  let html = '<div class="inbox-section">';

  for (const item of inboxData) {
    if (item.itemType === 'approval') {
      html += renderApprovalItem(item);
    } else {
      html += renderEscalatedItem(item);
    }
  }

  html += '</div>';

  html += `
    <div class="quick-actions">
      <div class="quick-actions-title">Quick Actions</div>
      <button class="btn btn-primary" onclick="showNewTaskModal()" style="width: 100%; margin-bottom: var(--spacing-sm);">
        + Spawn Task
      </button>
    </div>
  `;

  container.innerHTML = html;
}

function renderApprovalItem(task) {
  return `
    <div class="inbox-item needs-approval" data-id="${task.id}" data-type="task">
      <div class="inbox-item-header">
        <span class="inbox-item-type approval">Needs Approval</span>
        <span class="inbox-item-time">${formatTimeAgo(task.lastUpdated || task.created)}</span>
      </div>
      <div class="inbox-item-title">${escapeHtml(task.title)}</div>
      <div class="inbox-item-meta"><span class="inbox-agent agent-${task.assignee}">${getAgentEmoji(task.assignee)} ${task.assignee}</span> • ${task.id}</div>
      <div class="inbox-actions">
        <button class="btn btn-sm btn-success" onclick="event.stopPropagation(); updateTaskStatus('${task.id}', 'done')">✓ Approve</button>
        <button class="btn btn-sm btn-danger" onclick="event.stopPropagation(); updateTaskStatus('${task.id}', 'in-progress')">✕ Reject</button>
      </div>
    </div>
  `;
}

function renderEscalatedItem(collab) {
  return `
    <div class="inbox-item escalated" data-id="${collab.id}" data-type="collab">
      <div class="inbox-item-header">
        <span class="inbox-item-type">Escalated</span>
        <span class="inbox-item-time">${formatTimeAgo(collab.lastActivity || collab.created)}</span>
      </div>
      <div class="inbox-item-title">${escapeHtml(collab.topic)}</div>
      <div class="inbox-item-meta">
        <span class="inbox-agent agent-${collab.initiator}">${getAgentEmoji(collab.initiator)} ${collab.initiator}</span> → <span class="inbox-agent agent-${collab.tagged}">${getAgentEmoji(collab.tagged)} ${collab.tagged}</span>
      </div>
      <div class="inbox-actions">
        <button class="btn btn-sm btn-success" onclick="event.stopPropagation(); resolveCollab('${collab.id}')">✓ Resolve</button>
      </div>
    </div>
  `;
}

// ===========================================
// EXPANDED CARD VIEW
// ===========================================

async function expandItem(id, type) {
  expandedItemId = id;
  const overlay = document.getElementById('expanded-overlay');
  const content = document.getElementById('expanded-content');

  overlay.style.display = 'flex';
  content.innerHTML = '<div class="loading-state">Loading...</div>';

  try {
    let html = '';

    if (type === 'task') {
      html = await loadTaskDetail(id);
    } else if (type === 'collab') {
      html = await loadCollabDetail(id);
    } else if (type === 'standup') {
      html = await loadStandupDetail(id);
    }

    content.innerHTML = html;
  } catch (err) {
    content.innerHTML = `<div class="error-state">Error loading: ${err.message}</div>`;
  }
}

function closeExpandedCard() {
  document.getElementById('expanded-overlay').style.display = 'none';
  expandedItemId = null;
}

async function loadTaskDetail(taskId) {
  const response = await fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`);
  const data = await response.json();
  const task = data.tasks.find(t => t.id === taskId);

  if (!task) throw new Error('Task not found');

  return `
    <div class="expanded-header">
      <span class="timeline-card-type task">📋 Task</span>
      <h2>${escapeHtml(task.title)}</h2>
    </div>
    <div class="expanded-body">
      <div style="margin-bottom: var(--spacing-md);">
        <strong>Status:</strong> <span class="card-badge ${task.status}">${formatStatus(task.status)}</span>
      </div>
      <div style="margin-bottom: var(--spacing-md);">
        <strong>Assignee:</strong> ${getAgentEmoji(task.assignee)} ${task.assignee}
      </div>
      <div style="margin-bottom: var(--spacing-md);">
        <strong>Created:</strong> ${formatDate(task.created)}
      </div>
      ${task.description ? `
        <div style="margin-bottom: var(--spacing-md);">
          <strong>Description:</strong>
          <p style="margin-top: var(--spacing-xs); color: var(--text-secondary);">${escapeHtml(task.description)}</p>
        </div>
      ` : ''}
      ${task.result ? `
        <div style="margin-bottom: var(--spacing-md);">
          <strong>Result:</strong>
          <p style="margin-top: var(--spacing-xs); color: var(--text-secondary);">${escapeHtml(task.result)}</p>
        </div>
      ` : ''}
    </div>
    <div class="expanded-footer" style="display: flex; gap: var(--spacing-sm); margin-top: var(--spacing-lg);">
      ${renderTaskActions(task)}
    </div>
  `;
}

function renderTaskActions(task) {
  if (task.status === 'needs-approval') {
    return `
      <button class="btn btn-success" onclick="updateTaskStatus('${task.id}', 'done'); closeExpandedCard();">✓ Approve</button>
      <button class="btn btn-danger" onclick="updateTaskStatus('${task.id}', 'in-progress'); closeExpandedCard();">✕ Reject</button>
    `;
  }
  if (task.status === 'queued') {
    return `<button class="btn btn-primary" onclick="updateTaskStatus('${task.id}', 'in-progress'); closeExpandedCard();">Start</button>`;
  }
  if (task.status === 'in-progress') {
    return `
      <button class="btn btn-success" onclick="updateTaskStatus('${task.id}', 'done'); closeExpandedCard();">Complete</button>
      <button class="btn btn-ghost" onclick="updateTaskStatus('${task.id}', 'needs-approval'); closeExpandedCard();">Needs Approval</button>
    `;
  }
  return '';
}

async function loadCollabDetail(collabId) {
  const response = await fetch(`${API_BASE}/api/collabs/${collabId}?_t=${Date.now()}`);
  const collab = await response.json();

  let html = `
    <div class="expanded-header">
      <span class="timeline-card-type collab">💬 Collaboration</span>
      <h2>${escapeHtml(collab.topic)}</h2>
      <div style="margin-top: var(--spacing-sm);">
        <span class="card-badge ${collab.status}">${collab.status}</span>
        <span style="color: var(--text-secondary); margin-left: var(--spacing-sm);">
          ${getAgentEmoji(collab.initiator)} ${collab.initiator}
          <span style="color: var(--text-muted);">→</span>
          ${getAgentEmoji(collab.tagged)} ${collab.tagged}
        </span>
      </div>
    </div>
    <div class="expanded-body">
      <div class="exchange-container">
  `;

  let currentRound = 0;
  for (const exchange of collab.exchanges || []) {
    if (exchange.round !== currentRound) {
      currentRound = exchange.round;
      html += `
        <div class="exchange-round">
          <span class="exchange-round-badge">Round ${currentRound}/2</span>
        </div>
      `;
    }

    const isInitiator = exchange.from === collab.initiator;
    html += `
      <div class="exchange-bubble ${isInitiator ? 'left' : 'right'}">
        <div class="exchange-bubble-header">
          <span>${getAgentEmoji(exchange.from)} ${exchange.from}</span>
          <span>${formatTime(exchange.timestamp)}</span>
        </div>
        <div class="exchange-bubble-message">${escapeHtml(exchange.message)}</div>
      </div>
    `;
  }

  html += '</div></div>';

  if (collab.status === 'open' || collab.status === 'escalated') {
    html += `
      <div class="expanded-footer" style="margin-top: var(--spacing-lg); display: flex; gap: var(--spacing-sm);">
        <button class="btn btn-success" onclick="resolveCollab('${collab.id}'); closeExpandedCard();">✓ Mark Resolved</button>
      </div>
    `;
  }

  return html;
}

async function loadStandupDetail(date) {
  const response = await fetch(`${API_BASE}/api/meetings/${date}?_t=${Date.now()}`);
  const meeting = await response.json();

  let html = `
    <div class="expanded-header">
      <span class="timeline-card-type standup">🤝 Daily Standup</span>
      <h2>${escapeHtml(meeting.topic)}</h2>
      <div style="margin-top: var(--spacing-sm); color: var(--text-secondary);">
        ${formatDate(meeting.date)} • ${meeting.participants.length} participants • ${meeting.turns?.length || 0} turns
      </div>
    </div>
    <div class="expanded-body">
  `;

  if (meeting.turns) {
    html += '<div style="margin-bottom: var(--spacing-lg);">';
    for (const turn of meeting.turns) {
      html += `
        <div class="transcript-turn" data-agent="${turn.agent}">
          <div class="transcript-avatar">${getAgentEmoji(turn.agent)}</div>
          <div class="transcript-content">
            <div class="transcript-header">
              <span class="transcript-agent agent-${turn.agent}">${turn.agent}</span>
              <span class="transcript-turn-num">Turn ${turn.turn}</span>
            </div>
            <div class="transcript-message">${escapeHtml(turn.message)}</div>
          </div>
        </div>
      `;
    }
    html += '</div>';
  }

  if (meeting.actionItems?.length > 0) {
    html += `
      <div class="transcript-actions">
        <div class="transcript-section-title">⚡ Action Items (${meeting.actionItems.length})</div>
        ${meeting.actionItems.map(item => `
          <div class="action-item">
            <div class="action-item-dot" style="background: var(--agent-${item.assignee});"></div>
            <div>
              <div class="action-item-text">${escapeHtml(item.task)}</div>
              <div class="action-item-meta">Assigned to ${item.assignee} • ${item.type}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  html += '</div>';
  return html;
}

// ===========================================
// ACTIONS
// ===========================================

async function updateTaskStatus(taskId, status) {
  try {
    const response = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });

    if (response.ok) {
      // Clear caches and refresh
      lastKnownState.timeline = null;
      lastKnownState.inbox = null;
      await loadAllData();
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error: ${err.message}`);
  }
}

async function resolveCollab(collabId) {
  try {
    const response = await fetch(`${API_BASE}/api/collabs/${collabId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved', resolution: 'resolved_by_user' })
    });

    if (response.ok) {
      lastKnownState.timeline = null;
      lastKnownState.inbox = null;
      await loadAllData();
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error: ${err.message}`);
  }
}

// ===========================================
// MODALS
// ===========================================

function showNewTaskModal() {
  document.getElementById('new-task-modal').style.display = 'flex';
}

function closeNewTaskModal() {
  document.getElementById('new-task-modal').style.display = 'none';
}

async function submitNewTask(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);

  const taskData = {
    title: formData.get('title'),
    assignee: formData.get('assignee'),
    description: formData.get('description'),
    priority: 'medium'
  };

  try {
    const response = await fetch(`${API_BASE}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(taskData)
    });

    if (response.ok) {
      closeNewTaskModal();
      form.reset();
      lastKnownState.timeline = null;
      await loadTimeline(true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error: ${err.message}`);
  }
}

function toggleStrategyPanel() {
  // Strategy would be shown in expanded view
  alert('Strategy view coming soon');
}

// ===========================================
// HELPERS
// ===========================================

function getAgentEmoji(agent) {
  const emojis = {
    dev: '💻',
    scout: '🔍',
    content: '✍️',
    ops: '🔧',
    atlas: '🌍',
    ledger: '💰',
    rawy: '🎬',
    main: '🎬'
  };
  return emojis[agent] || '👤';
}

function formatStatus(status) {
  return status.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function formatTimeAgo(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(isoStr);
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Close modal on overlay click
document.getElementById('expanded-overlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'expanded-overlay') closeExpandedCard();
});

document.getElementById('new-task-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'new-task-modal') closeNewTaskModal();
});

// ===========================================
// AGENT DETAIL MODAL HELPERS
// ===========================================

function handleTaskClick(taskId) {
  // Close the agent detail modal
  closeExpandedCard();

  // Find the task card in the timeline
  const taskCard = document.querySelector(`.timeline-card[data-task-id="${taskId}"]`);
  if (taskCard) {
    // Scroll to the task card
    taskCard.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Add highlight animation
    taskCard.classList.add('task-highlight');

    // Remove highlight after animation completes
    setTimeout(() => {
      taskCard.classList.remove('task-highlight');
    }, 1500);

    // Simulate a click to expand the task
    setTimeout(() => {
      taskCard.click();
    }, 600);
  }
}

function renderCollabMessageBubbles(collab, currentAgent) {
  if (!collab.exchanges || collab.exchanges.length === 0) {
    return '';
  }

  const firstExchange = collab.firstExchange || collab.exchanges[0];
  const lastExchange = collab.lastExchange || collab.exchanges[collab.exchanges.length - 1];
  const hasMultipleExchanges = collab.exchanges.length > 1;

  let html = '<div class="agent-detail-collab-messages"><div class="agent-detail-collab-bubbles">';

  // First message (always from initiator, shown on left)
  html += `
    <div class="agent-detail-message-bubble left">
      <div class="agent-detail-message-bubble-header">
        ${getAgentEmoji(firstExchange.from)} ${firstExchange.from} • ${formatTime(firstExchange.timestamp)}
      </div>
      ${escapeHtml(firstExchange.message)}
    </div>
  `;

  // Show divider if there are multiple exchanges
  if (hasMultipleExchanges) {
    html += `
      <div class="agent-detail-collab-messages-divider">
        <span>${collab.exchangesCount} exchanges</span>
      </div>
    `;
  }

  // Last message (shown on right)
  // For initiated collabs: last message is from tagged (responder)
  // For helped collabs: last message is from current agent (the helper)
  html += `
    <div class="agent-detail-message-bubble right">
      <div class="agent-detail-message-bubble-header">
        ${getAgentEmoji(lastExchange.from)} ${lastExchange.from} • ${formatTime(lastExchange.timestamp)}
      </div>
      ${escapeHtml(lastExchange.message)}
    </div>
  `;

  html += '</div></div>';
  return html;
}
