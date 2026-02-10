// Raw Studio CEO Dashboard - Main App

const API_BASE = '';
let currentView = 'tasks';
let refreshInterval;
let countdownInterval;
let countdownValue = 60;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  loadView('tasks');
  startAutoRefresh();
  createMobileMenuToggle();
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
  
  // Update title
  const titles = {
    tasks: 'Task Board',
    activity: 'Agent Activity',
    'team-chat': 'Team Chat',
    strategy: 'Strategy',
    approvals: 'Approval Queue'
  };
  title.textContent = titles[view] || 'Dashboard';
  
  // Show loading
  if (!force || content.children.length === 0) {
    content.innerHTML = '<div class="loading"><span class="spinner">⟳</span> Loading...</div>';
  }
  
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

// Task Board
async function renderTasks(container) {
  const response = await fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`);
  const data = await response.json();
  
  if (!data.tasks || data.tasks.length === 0) {
    container.innerHTML = renderEmptyState('No tasks found', '📋');
    return;
  }
  
  // Group by assignee
  const byAssignee = {};
  data.tasks.forEach(task => {
    const assignee = task.assignee || 'unassigned';
    if (!byAssignee[assignee]) byAssignee[assignee] = [];
    byAssignee[assignee].push(task);
  });
  
  // Update approval badge
  const approvals = data.tasks.filter(t => t.status === 'needs-approval');
  document.getElementById('approval-count').textContent = approvals.length;
  document.getElementById('approval-count').style.display = approvals.length ? 'inline-block' : 'none';
  
  let html = '';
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
          ${tasks.map(task => renderTaskCard(task)).join('')}
        </div>
      </div>
    `;
  });
  
  container.innerHTML = html;
}

function renderTaskCard(task) {
  const priorityClass = task.priority || 'medium';
  const statusClass = task.status.replace(/\s+/g, '-');
  
  return `
    <div class="task-card">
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
    </div>
  `;
}

// Agent Activity
async function renderActivity(container) {
  const response = await fetch(`${API_BASE}/api/agent-activity?_t=${Date.now()}`);
  const activities = await response.json();
  
  if (activities.length === 0) {
    container.innerHTML = renderEmptyState('No activity logs found', '🤖');
    return;
  }
  
  container.innerHTML = `
    <div class="activity-timeline">
      ${activities.map(activity => renderActivityItem(activity)).join('')}
    </div>
  `;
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

// Strategy View
async function renderStrategy(container) {
  const response = await fetch(`${API_BASE}/api/strategy/html?_t=${Date.now()}`);
  const data = await response.json();
  
  container.innerHTML = `
    <div class="strategy-container">
      <div class="strategy-content">
        ${data.html}
      </div>
    </div>
  `;
}

// Approvals Queue
async function renderApprovals(container) {
  const response = await fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`);
  const data = await response.json();
  
  const approvals = data.tasks.filter(t => t.status === 'needs-approval');
  
  if (approvals.length === 0) {
    container.innerHTML = renderEmptyState('No items waiting for approval', '✅');
    document.getElementById('approval-count').style.display = 'none';
    return;
  }
  
  document.getElementById('approval-count').textContent = approvals.length;
  document.getElementById('approval-count').style.display = 'inline-block';
  
  container.innerHTML = `
    <div class="task-section">
      <h3 class="task-section-title">
        🚨 Needs Your Approval
        <span class="count">${approvals.length}</span>
      </h3>
      <div class="task-grid">
        ${approvals.map(task => renderTaskCard(task)).join('')}
      </div>
    </div>
  `;
}

// Team Chat View - Session pairs (First instruction → Last result)
async function renderTeamChat(container) {
  const response = await fetch(`${API_BASE}/api/team-chat?_t=${Date.now()}`);
  const sessions = await response.json();

  if (sessions.length === 0) {
    container.innerHTML = renderEmptyState('No team conversations found', '💬');
    return;
  }

  // Build session-pair timeline HTML
  let html = `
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
    
    // Find instruction (first user message) and result (last assistant message)
    const instruction = session.messages.find(m => m.role === 'user');
    const result = session.messages.find(m => m.role === 'assistant');
    
    // Session separator line (except for first)
    if (index > 0) {
      html += `<div class="session-separator"></div>`;
    }
    
    // Session container
    html += `<div class="session-pair">`;
    
    // Session header with agent and time
    html += `
      <div class="session-pair-header">
        <div class="session-agent-badge ${agentColor}">
          <span class="session-agent-emoji">${agentEmoji}</span>
          <span class="session-agent-name">${agent}</span>
        </div>
        <time class="session-time">${sessionTime}</time>
      </div>
    `;
    
    // Instruction bubble (Rawy → Agent)
    if (instruction) {
      const content = truncateContent(instruction.content, 300);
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
            <div class="message-content">${escapeHtml(content)}</div>
          </div>
        </div>
      `;
    }
    
    // Result bubble (Agent → Rawy)
    if (result) {
      const content = truncateContent(result.content, 500);
      const fileMentions = extractFileMentions(result.content);
      
      html += `
        <div class="session-message result">
          <div class="message-avatar ${agentColor}">
            <span class="avatar-emoji">${agentEmoji}</span>
          </div>
          <div class="session-message-body">
            <div class="session-message-header">
              <span class="message-from ${agentColor}">${agent}</span>
              <span class="message-arrow">→</span>
              <span class="message-to agent-rawy">@Rawy</span>
            </div>
            <div class="message-content">${escapeHtml(content)}</div>
            ${fileMentions.length > 0 ? `
              <div class="message-files">
                ${fileMentions.map(f => `<span class="message-file">📄 ${escapeHtml(f)}</span>`).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }
    
    html += `</div>`; // Close session-pair
  });

  html += `
      </div>
    </div>
  `;
  
  container.innerHTML = html;
  
  // Auto-scroll to bottom
  setTimeout(() => {
    const timeline = document.getElementById('chat-timeline');
    if (timeline) {
      timeline.scrollTop = timeline.scrollHeight;
    }
  }, 100);
}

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
  // Match file paths like /path/to/file.ext or file.ext
  const fileRegex = /(?:\/|\s|^)([\w\-\.\/]+\.(?:js|ts|json|md|css|html|py|txt|yml|yaml|sh|jsx|tsx|vue))(?=\s|$|["'\n])/gi;
  let match;
  while ((match = fileRegex.exec(text)) !== null) {
    const file = match[1].split('/').pop();
    if (!files.includes(file)) files.push(file);
  }
  return files.slice(0, 3); // Limit to 3 files
}

function truncateContent(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

function formatTime(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });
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
  // Clear any existing intervals to prevent duplicates
  if (refreshInterval) clearInterval(refreshInterval);
  if (countdownInterval) clearInterval(countdownInterval);
  
  // Main refresh interval - reloads data every 60 seconds
  refreshInterval = setInterval(() => {
    console.log('[Auto-refresh] Reloading view:', currentView);
    loadView(currentView, true);
    resetCountdown();
  }, 60000);
  
  // Countdown interval - updates the UI every second
  countdownInterval = setInterval(() => {
    countdownValue--;
    if (countdownValue <= 0) {
      countdownValue = 60; // Reset happens via the main interval, but sync here too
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
  console.log('[Auto-refresh] Countdown reset to 60s');
}
