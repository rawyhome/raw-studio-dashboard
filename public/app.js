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
let currentMeetingDate = null;

// ========== STATE MANAGEMENT FOR NO-FLASH REFRESH ==========
const previousState = {
  dashboard: null,
  tasks: null,
  analytics: null,
  office: null,
  meetings: null,
  meetingTranscript: null,
  agentStatus: null,
  activity: null,
  collabs: null,
  collabDetail: null
};

// Cache for office animations - track which agents we've animated
const officeAnimationState = {
  lastAgentStatuses: {},
  lastSessionIds: new Set()
};

// Incremental DOM update helper - only updates if content changed
function incrementalUpdate(container, newHTML, viewKey) {
  if (!container) return;
  
  // If this is the first render or force refresh, do full render
  if (previousState[viewKey] === null) {
    container.innerHTML = newHTML;
    previousState[viewKey] = newHTML;
    return;
  }
  
  // If content hasn't changed, skip update
  if (previousState[viewKey] === newHTML) {
    return;
  }
  
  // Content changed - update and cache
  container.innerHTML = newHTML;
  previousState[viewKey] = newHTML;
}

// Surgical update for specific elements within a view
function updateElementIfChanged(parent, selector, newHTML) {
  const el = parent.querySelector(selector);
  if (el && el.innerHTML !== newHTML) {
    el.innerHTML = newHTML;
    return true;
  }
  return false;
}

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
      location.hash = view;
    });
  });

  document.getElementById('btn-refresh').addEventListener('click', () => {
    // Clear cache for current view to force refresh
    previousState[currentView] = null;
    loadView(currentView, true);
    resetCountdown();
  });
}

// Hash-based routing
function initHashRouting() {
  window.addEventListener('hashchange', () => {
    const view = location.hash.replace('#', '') || 'dashboard';
    const navItem = document.querySelector(`.nav-item[data-view="${view}"]`);
    if (navItem) {
      setActiveNav(navItem);
    }
    loadView(view);
  });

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

// View Loading with incremental updates
async function loadView(view, force = false) {
  currentView = view;
  
  // Reset meeting transcript when leaving meetings view
  if (view !== 'meetings') {
    currentMeetingDate = null;
  }
  const content = document.getElementById('content');
  const title = document.getElementById('page-title');
  
  const titles = {
    dashboard: 'Dashboard',
    tasks: 'Task Board',
    office: 'Office',
    collabs: 'Collaborations',
    meetings: 'Meetings',
    analytics: 'Analytics'
  };
  title.textContent = titles[view] || 'Dashboard';
  
  // Only show loading spinner on first load, not on refresh
  if (!force && previousState[view] === null) {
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
      case 'office':
        await renderOffice(content);
        break;
      case 'collabs':
        await renderCollabs(content);
        break;
      case 'meetings':
        await renderMeetings(content);
        break;
      case 'analytics':
        await renderAnalytics(content);
        break;
    }
    setTimeout(() => content.classList.remove('view-enter'), 400);
    updateLastUpdated();
  } catch (err) {
    content.classList.remove('view-enter');
    // Only show error if we haven't rendered anything yet
    if (previousState[view] === null) {
      content.innerHTML = `<div class="error-state">Error loading ${view}: ${err.message}</div>`;
    }
  }
}

// ========== DASHBOARD VIEW (Incremental) ==========

async function renderDashboard(container) {
  try {
    const [tasksRes, activityRes, strategyRes] = await Promise.all([
      fetch(`${API_BASE}/api/tasks?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/activity?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/strategy/html?_t=${Date.now()}`)
    ]);
    
    const tasksData = await tasksRes.json();
    const activities = await activityRes.json();
    const strategyData = await strategyRes.json();
    
    // Get action items
    const actionItems = tasksData.tasks.filter(t => 
      t.status === 'needs-approval' || t.status === 'blocked'
    );
    
    let html = '<div class="dashboard-content">';
    
    // Activity Feed - Full width
    html += `
      <div class="activity-feed">
        <div class="activity-feed-header">
          📝 Recent Activity
        </div>
        <div class="activity-feed-list" id="activity-list">
          ${activities.length === 0 
            ? '<div class="activity-empty">No recent activity</div>'
            : activities.map(a => `
              <div class="activity-item" data-activity-id="${a.id || a.timestamp}">
                <span class="activity-timestamp">${formatTime(a.timestamp)}</span>
                <span class="activity-agent-icon">${getAgentEmoji(a.agent)}</span>
                <span class="activity-description">${escapeHtml(a.description)}</span>
              </div>
            `).join('')
          }
        </div>
      </div>
    `;
    
    // Action Items
    html += `
      <div class="action-items">
        <div class="action-items-header">
          🚨 Action Items
        </div>
        <div class="action-items-list" id="action-items-list">
          ${actionItems.length === 0
            ? '<div class="activity-empty">No action items</div>'
            : actionItems.map(item => `
              <div class="action-item" data-task-id="${item.id}">
                <span class="action-item-type">${item.status === 'blocked' ? 'Blocked' : 'Needs Approval'}</span>
                <div class="action-item-content">
                  <div class="action-item-title">${escapeHtml(item.title)}</div>
                  <div class="action-item-meta">${getAgentEmoji(item.assignee)} ${item.assignee} • ${item.id}</div>
                </div>
                <div class="action-item-actions">
                  <button class="btn-action btn-action-approve" onclick="updateTaskStatus('${item.id}', 'done')" title="Approve">✓</button>
                  <button class="btn-action btn-action-reject" onclick="updateTaskStatus('${item.id}', 'queued')" title="Reject">✕</button>
                </div>
              </div>
            `).join('')
          }
        </div>
      </div>
    `;
    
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
    
    html += '</div>';
    
    incrementalUpdate(container, html, 'dashboard');
  } catch (err) {
    if (previousState.dashboard === null) {
      container.innerHTML = `<div class="error-state">Error loading dashboard: ${err.message}</div>`;
    }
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
  strategyExpanded = true;
  previousState.dashboard = null; // Force refresh
  loadView('dashboard', true);
}

function cancelStrategyEdit() {
  strategyEditMode = false;
  previousState.dashboard = null; // Force refresh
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
      previousState.dashboard = null; // Force refresh
      loadView('dashboard', true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error saving strategy: ${err.message}`);
  }
}

// ========== KANBAN BOARD VIEW (Incremental) ==========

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
      <div class="kanban-column" data-column="${key}">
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
  incrementalUpdate(container, html, 'tasks');
}

function renderKanbanCard(task) {
  const isExpanded = expandedTasks.has(task.id);
  const priorityClass = task.priority || 'medium';
  const assigneeClass = task.assignee || 'ops';
  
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
  if (currentView === 'tasks') {
    previousState.tasks = null; // Force refresh to show expanded state
    const content = document.getElementById('content');
    renderKanbanBoard(content);
  }
}

// ========== VIRTUAL OFFICE VIEW ==========

async function renderOffice(container) {
  try {
    // Fetch agent status, recent activity, AND active collaborations
    const [statusRes, activityRes, collabsRes] = await Promise.all([
      fetch(`${API_BASE}/api/agent-status?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/activity?limit=20&_t=${Date.now()}`),
      fetch(`${API_BASE}/api/collabs/active?_t=${Date.now()}`)
    ]);
    
    const agentStatuses = await statusRes.json();
    const activities = await activityRes.json();
    const activeCollabsData = await collabsRes.json();
    const activeCollabs = activeCollabsData.active || [];
    
    // Build office scene
    let html = '<div class="virtual-office-container">';
    
    // Office scene with SVG connections
    html += '<div class="office-scene" id="office-scene">';
    
    // SVG connection lines (base lines)
    html += `
      <svg class="office-connections" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice">
        <path class="connection-line" id="line-scout" d="M 500 300 Q 350 200 160 130" />
        <path class="connection-line" id="line-content" d="M 500 300 Q 650 200 840 130" />
        <path class="connection-line" id="line-dev" d="M 500 300 Q 350 400 160 470" />
        <path class="connection-line" id="line-ops" d="M 500 300 Q 650 400 840 470" />
      </svg>
    `;
    
    // Active collaboration lines overlay
    const agentPositions = {
      scout: { x: 160, y: 130 },
      content: { x: 840, y: 130 },
      dev: { x: 160, y: 470 },
      ops: { x: 840, y: 470 }
    };
    
    // Track which agents have active collabs
    const agentsInCollab = new Set();
    
    // Add collaboration connection lines
    for (const collab of activeCollabs) {
      const start = agentPositions[collab.initiator];
      const end = agentPositions[collab.tagged];
      
      if (start && end) {
        agentsInCollab.add(collab.initiator);
        agentsInCollab.add(collab.tagged);
        
        const lineClass = collab.status === 'escalated' ? 'escalated' : 'open';
        
        html += `
          <div class="collab-connection-line ${lineClass}"
               style="left: ${start.x}px; top: ${start.y}px; 
                      width: ${Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2))}px;
                      transform: rotate(${Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI}deg);"></div>
        `;
      }
    }
    
    // Agent desks
    const agents = ['scout', 'content', 'dev', 'ops'];
    const agentEmojis = { scout: '🔍', content: '✍️', dev: '💻', ops: '🔧' };
    
    agents.forEach(agent => {
      const status = agentStatuses[agent] || { status: 'idle', task: null };
      const isWorking = status.status === 'working';
      const taskText = status.task || (isWorking ? 'Processing...' : 'No active task');
      const displayTask = taskText.length > 40 ? taskText.substring(0, 40) + '...' : taskText;
      
      // Check if agent has active collab
      const hasCollab = agentsInCollab.has(agent);
      const isPinged = activeCollabs.some(c => c.tagged === agent && c.status === 'open');
      
      // Count completed tasks for this agent today
      const completedToday = activities.filter(a => 
        a.agent === agent && 
        a.description?.toLowerCase().includes('completed')
      ).length;
      
      // Count open collabs for this agent
      const openCollabs = activeCollabs.filter(c => 
        c.initiator === agent || c.tagged === agent
      ).length;
      
      html += `
        <div class="agent-desk ${isWorking ? 'working' : ''} ${hasCollab ? 'has-active-collab' : ''} ${isPinged ? 'is-pinged' : ''}" 
             data-agent="${agent}" 
             onclick="openAgentPanel('${agent}')">
          <div class="desk-avatar">${agentEmojis[agent]}</div>
          <div class="desk-name">${agent.charAt(0).toUpperCase() + agent.slice(1)}</div>
          <div class="desk-status">
            <span class="status-dot ${status.status}"></span>
            <span>${status.status}</span>
          </div>
          <div class="desk-task">${escapeHtml(displayTask)}</div>
          ${hasCollab ? `<div class="desk-collab-badge">💬 ${openCollabs}</div>` : ''}
          <div class="typing-indicator">
            <span class="typing-dot" style="color: var(--agent-${agent})"></span>
            <span class="typing-dot" style="color: var(--agent-${agent})"></span>
            <span class="typing-dot" style="color: var(--agent-${agent})"></span>
          </div>
          <div class="task-stack">
            ${Array(5).fill(0).map((_, i) => `
              <div class="task-stack-dot ${i < completedToday ? 'completed' : ''}"></div>
            `).join('')}
          </div>
        </div>
      `;
    });
    
    // Rawy's desk (center)
    const rawyStatus = getRawyStatus(agentStatuses);
    const escalatedCount = activeCollabs.filter(c => c.status === 'escalated').length;
    
    html += `
      <div class="rawy-desk ${escalatedCount > 0 ? 'has-escalations' : ''}" onclick="openRawyPanel()">
        <div class="desk-avatar">⚙️</div>
        <div class="desk-name">Rawy</div>
        <div class="rawy-status">${rawyStatus}</div>
        ${escalatedCount > 0 ? `<div class="rawy-escalation-badge">⬆️ ${escalatedCount}</div>` : ''}
      </div>
    `;
    
    html += '</div>'; // End office-scene
    
    // Office stats below
    const totalCompleted = activities.filter(a => 
      a.description?.toLowerCase().includes('completed')
    ).length;
    const activeAgents = agents.filter(a => agentStatuses[a]?.status === 'working').length;
    
    html += `
      <div class="office-stats">
        <div class="office-stat">
          <div class="office-stat-value">${activeAgents}</div>
          <div class="office-stat-label">Active Now</div>
        </div>
        <div class="office-stat">
          <div class="office-stat-value">${totalCompleted}</div>
          <div class="office-stat-label">Completed Today</div>
        </div>
        <div class="office-stat">
          <div class="office-stat-value">${activities.length}</div>
          <div class="office-stat-label">Recent Activities</div>
        </div>
        <div class="office-stat collab-stat">
          <div class="office-stat-value">${activeCollabs.length}</div>
          <div class="office-stat-label">Active Collabs</div>
        </div>
      </div>
    `;
    
    html += '</div>'; // End container
    
    incrementalUpdate(container, html, 'office');
    
    // Trigger animations based on state changes
    triggerOfficeAnimations(agentStatuses, activities);
    
  } catch (err) {
    if (previousState.office === null) {
      container.innerHTML = `<div class="error-state">Error loading office: ${err.message}</div>`;
    }
  }
}

function getRawyStatus(agentStatuses) {
  const working = Object.entries(agentStatuses).filter(([_, s]) => s.status === 'working');
  if (working.length === 0) return 'Monitoring team...';
  if (working.length === 1) return `Managing ${working[0][0]}...`;
  return `Managing ${working.length} agents...`;
}

function triggerOfficeAnimations(newStatuses, activities) {
  const scene = document.getElementById('office-scene');
  if (!scene) return;
  
  // Check for state changes and trigger animations
  Object.entries(newStatuses).forEach(([agent, status]) => {
    const prevStatus = officeAnimationState.lastAgentStatuses[agent];
    
    // New working state - trigger delegation animation
    if (status.status === 'working' && (!prevStatus || prevStatus.status !== 'working')) {
      triggerDelegationAnimation(agent, status.task);
    }
    
    // Completed - trigger completion animation
    if (status.status === 'idle' && prevStatus?.status === 'working') {
      triggerCompletionAnimation(agent);
    }
  });
  
  // Update cached state
  officeAnimationState.lastAgentStatuses = JSON.parse(JSON.stringify(newStatuses));
}

function triggerDelegationAnimation(agent, taskText) {
  const scene = document.getElementById('office-scene');
  if (!scene) return;
  
  // Animate connection line
  const line = document.getElementById(`line-${agent}`);
  if (line) {
    line.classList.add('active', 'delegating');
    line.style.stroke = getComputedStyle(document.documentElement).getPropertyValue(`--agent-${agent}`).trim();
    
    setTimeout(() => {
      line.classList.remove('active', 'delegating');
      line.style.stroke = '';
    }, 1000);
  }
  
  // Create flying task card
  const card = document.createElement('div');
  card.className = 'flying-card delegating';
  card.textContent = taskText && taskText.length > 25 ? taskText.substring(0, 25) + '...' : (taskText || 'New Task');
  card.style.left = 'calc(50% - 40px)';
  card.style.top = 'calc(50% - 15px)';
  
  // Set destination based on agent position
  const destinations = {
    scout: { left: '80px', top: '130px' },
    content: { right: '80px', top: '130px' },
    dev: { left: '80px', bottom: '130px' },
    ops: { right: '80px', bottom: '130px' }
  };
  
  const dest = destinations[agent];
  Object.assign(card.style, dest);
  
  scene.appendChild(card);
  setTimeout(() => card.remove(), 1000);
}

function triggerCompletionAnimation(agent) {
  const scene = document.getElementById('office-scene');
  if (!scene) return;
  
  // Animate connection line
  const line = document.getElementById(`line-${agent}`);
  if (line) {
    line.classList.add('active', 'completing');
    line.style.stroke = 'var(--accent-green)';
    
    setTimeout(() => {
      line.classList.remove('active', 'completing');
      line.style.stroke = '';
    }, 1000);
  }
  
  // Create flying result card
  const card = document.createElement('div');
  card.className = 'flying-card completing success';
  card.textContent = '✅ Complete';
  
  // Start from agent position
  const starts = {
    scout: { left: '160px', top: '130px' },
    content: { right: '160px', top: '130px' },
    dev: { left: '160px', bottom: '130px' },
    ops: { right: '160px', bottom: '130px' }
  };
  
  const start = starts[agent];
  Object.assign(card.style, start);
  card.style.left = start.left || 'auto';
  card.style.right = start.right || 'auto';
  card.style.top = start.top || 'auto';
  card.style.bottom = start.bottom || 'auto';
  
  // Animate to center
  scene.appendChild(card);
  
  // Update animation destination via CSS custom properties or direct style
  setTimeout(() => {
    card.style.left = 'calc(50% - 40px)';
    card.style.right = 'auto';
    card.style.top = 'calc(50% - 15px)';
    card.style.bottom = 'auto';
  }, 50);
  
  setTimeout(() => card.remove(), 1000);
}

function openAgentPanel(agent) {
  // Fetch agent history and show side panel
  fetch(`${API_BASE}/api/team-chat?agent=${agent}&limit=5&_t=${Date.now()}`)
    .then(res => res.json())
    .then(sessions => {
      showSidePanel(agent, sessions);
    })
    .catch(err => console.error('Failed to load agent history:', err));
}

function openRawyPanel() {
  // Show Rawy's delegation summary
  fetch(`${API_BASE}/api/activity?limit=10&_t=${Date.now()}`)
    .then(res => res.json())
    .then(activities => {
      showRawyPanel(activities);
    })
    .catch(err => console.error('Failed to load Rawy activity:', err));
}

function showSidePanel(agent, sessions) {
  // Remove existing panel
  const existing = document.getElementById('side-panel-overlay');
  if (existing) existing.remove();
  
  const agentEmojis = { scout: '🔍', content: '✍️', dev: '💻', ops: '🔧' };
  const agentColors = { 
    scout: 'var(--agent-scout)', 
    content: 'var(--agent-content)', 
    dev: 'var(--agent-dev)', 
    ops: 'var(--agent-ops)' 
  };
  
  let interactionsHTML = '';
  if (sessions.length === 0) {
    interactionsHTML = '<p style="color: var(--text-tertiary); font-size: 13px;">No recent interactions</p>';
  } else {
    sessions.slice(0, 5).forEach(session => {
      const instruction = session.messages.find(m => m.role === 'user');
      const result = session.messages.find(m => m.role === 'assistant');
      const time = session.timestamp ? formatDateTime(session.timestamp) : 'Unknown';
      
      interactionsHTML += `
        <div class="interaction-item">
          <div class="interaction-item-header">
            <span>${time}</span>
            <span class="interaction-item-direction">Rawy → ${agent}</span>
          </div>
          ${instruction ? `<div class="interaction-item-content">${escapeHtml(instruction.content.substring(0, 100))}${instruction.content.length > 100 ? '...' : ''}</div>` : ''}
          ${result ? `<div class="interaction-item-result">${escapeHtml(result.content.substring(0, 100))}${result.content.length > 100 ? '...' : ''}</div>` : ''}
        </div>
      `;
    });
  }
  
  const panel = document.createElement('div');
  panel.id = 'side-panel-overlay';
  panel.className = 'side-panel-overlay';
  panel.innerHTML = `
    <div class="side-panel active">
      <div class="side-panel-header">
        <div class="side-panel-title">
          <span class="side-panel-avatar">${agentEmojis[agent]}</span>
          <span style="color: ${agentColors[agent]}">${agent.charAt(0).toUpperCase() + agent.slice(1)}</span>
        </div>
        <button class="side-panel-close" onclick="closeSidePanel()">×</button>
      </div>
      <div class="side-panel-content">
        <div class="side-panel-section">
          <div class="side-panel-section-title">Status</div>
          <div class="side-panel-info-row">
            <span class="side-panel-info-label">Current State</span>
            <span class="side-panel-info-value" id="panel-agent-status">Loading...</span>
          </div>
          <div class="side-panel-info-row">
            <span class="side-panel-info-label">Model</span>
            <span class="side-panel-info-value">Kimi K2.5</span>
          </div>
        </div>
        
        <div class="side-panel-section">
          <div class="side-panel-section-title">Recent Interactions</div>
          ${interactionsHTML}
        </div>
      </div>
    </div>
  `;
  
  document.body.appendChild(panel);
  
  // Fetch current status
  fetch(`${API_BASE}/api/agent-status?_t=${Date.now()}`)
    .then(res => res.json())
    .then(statuses => {
      const statusEl = document.getElementById('panel-agent-status');
      if (statusEl && statuses[agent]) {
        statusEl.textContent = statuses[agent].status;
        statusEl.style.color = statuses[agent].status === 'working' ? agentColors[agent] : 'var(--text-secondary)';
      }
    });
  
  // Close on overlay click
  panel.addEventListener('click', (e) => {
    if (e.target === panel) closeSidePanel();
  });
  
  // Animate in
  requestAnimationFrame(() => panel.classList.add('active'));
}

function showRawyPanel(activities) {
  const existing = document.getElementById('side-panel-overlay');
  if (existing) existing.remove();
  
  const delegations = activities.filter(a => 
    a.description?.toLowerCase().includes('delegat') ||
    a.description?.toLowerCase().includes('sent to')
  );
  
  const panel = document.createElement('div');
  panel.id = 'side-panel-overlay';
  panel.className = 'side-panel-overlay';
  panel.innerHTML = `
    <div class="side-panel active">
      <div class="side-panel-header">
        <div class="side-panel-title">
          <span class="side-panel-avatar">⚙️</span>
          <span style="color: var(--agent-rawy)">Rawy</span>
        </div>
        <button class="side-panel-close" onclick="closeSidePanel()">×</button>
      </div>
      <div class="side-panel-content">
        <div class="side-panel-section">
          <div class="side-panel-section-title">Today's Activity</div>
          <div class="side-panel-info-row">
            <span class="side-panel-info-label">Delegations Sent</span>
            <span class="side-panel-info-value">${delegations.length}</span>
          </div>
          <div class="side-panel-info-row">
            <span class="side-panel-info-label">Total Activities</span>
            <span class="side-panel-info-value">${activities.length}</span>
          </div>
        </div>
        
        <div class="side-panel-section">
          <div class="side-panel-section-title">Recent Delegations</div>
          ${delegations.length === 0 ? '<p style="color: var(--text-tertiary); font-size: 13px;">No recent delegations</p>' : 
            delegations.slice(0, 5).map(d => `
              <div class="interaction-item">
                <div class="interaction-item-header">
                  <span>${formatDateTime(d.timestamp)}</span>
                  <span class="interaction-item-direction">→ ${d.agent}</span>
                </div>
                <div class="interaction-item-content">${escapeHtml(d.description)}</div>
              </div>
            `).join('')
          }
        </div>
      </div>
    </div>
  `;
  
  document.body.appendChild(panel);
  panel.addEventListener('click', (e) => {
    if (e.target === panel) closeSidePanel();
  });
  requestAnimationFrame(() => panel.classList.add('active'));
}

function closeSidePanel() {
  const panel = document.getElementById('side-panel-overlay');
  if (panel) {
    panel.classList.remove('active');
    setTimeout(() => panel.remove(), 300);
  }
}

// ========== COLLABORATIONS VIEW ==========

let currentCollabId = null;

async function renderCollabs(container) {
  // If we have a selected collab, show detail view
  if (currentCollabId) {
    return renderCollabDetail(container, currentCollabId);
  }
  
  try {
    const [collabsRes, activeRes] = await Promise.all([
      fetch(`${API_BASE}/api/collabs?_t=${Date.now()}`),
      fetch(`${API_BASE}/api/collabs/active?_t=${Date.now()}`)
    ]);
    
    const data = await collabsRes.json();
    const activeData = await activeRes.json();
    
    const collabs = data.collabs || [];
    const activeCollabs = activeData.active || [];
    
    // Calculate stats
    const openCount = collabs.filter(c => c.status === 'open').length;
    const escalatedCount = collabs.filter(c => c.status === 'escalated').length;
    const resolvedCount = collabs.filter(c => c.status === 'resolved').length;
    
    let html = '<div class="collabs-container">';
    
    // Collabs header with stats
    html += `
      <div class="collabs-header">
        <div class="collabs-stats">
          <div class="collabs-stat open">
            <span class="collabs-stat-dot open"></span>
            <span class="collabs-stat-count">${openCount}</span>
            <span class="collabs-stat-label">Open</span>
          </div>
          <div class="collabs-stat escalated">
            <span class="collabs-stat-dot escalated"></span>
            <span class="collabs-stat-count">${escalatedCount}</span>
            <span class="collabs-stat-label">Escalated</span>
          </div>
          <div class="collabs-stat resolved">
            <span class="collabs-stat-dot resolved"></span>
            <span class="collabs-stat-count">${resolvedCount}</span>
            <span class="collabs-stat-label">Resolved</span>
          </div>
        </div>
        <button class="btn btn-primary" onclick="showNewCollabModal()">+ New Collab</button>
      </div>
    `;
    
    // Active collaborations banner
    if (activeCollabs.length > 0) {
      html += `
        <div class="collabs-active-banner">
          <div class="collabs-active-title">🔥 Active Now</div>
          <div class="collabs-active-list">
            ${activeCollabs.map(c => `
              <div class="collabs-active-item" onclick="openCollabDetail('${c.id}')">
                <span class="collabs-active-avatars">
                  <span class="collab-avatar small ${c.initiator}">${getAgentEmoji(c.initiator)}</span>
                  <span class="collabs-active-arrow">→</span>
                  <span class="collab-avatar small ${c.tagged}">${getAgentEmoji(c.tagged)}</span>
                </span>
                <span class="collabs-active-status ${c.status}">${c.status}</span>
                ${c.status === 'escalated' ? '<span class="collabs-escalation-badge">⬆️</span>' : ''}
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }
    
    // Collabs list
    if (collabs.length === 0) {
      html += `
        <div class="collabs-empty">
          <div class="collabs-empty-icon">💬</div>
          <h3>No collaborations yet</h3>
          <p>When agents ping each other for help, threads appear here</p>
        </div>
      `;
    } else {
      html += '<div class="collabs-list">';
      
      for (const collab of collabs) {
        const statusClass = collab.status;
        const statusEmoji = collab.status === 'open' ? '🟢' : collab.status === 'escalated' ? '🟠' : '🔵';
        const lastActivity = new Date(collab.created).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        
        html += `
          <div class="collab-card ${statusClass}" onclick="openCollabDetail('${collab.id}')">
            <div class="collab-card-header">
              <div class="collab-card-participants">
                <span class="collab-avatar ${collab.initiator}">${getAgentEmoji(collab.initiator)}</span>
                <span class="collab-arrow">→</span>
                <span class="collab-avatar ${collab.tagged}">${getAgentEmoji(collab.tagged)}</span>
              </div>
              <div class="collab-card-meta">
                <span class="collab-status-badge ${statusClass}">${statusEmoji} ${collab.status}</span>
                <span class="collab-date">${lastActivity}</span>
              </div>
            </div>
            <div class="collab-card-topic">${escapeHtml(collab.topic)}</div>
            <div class="collab-card-footer">
              <span class="collab-round-badge">Round ${collab.currentRound}/2</span>
              <span class="collab-exchanges">${collab.exchangesCount} exchanges</span>
            </div>
            ${collab.status === 'escalated' ? `
              <div class="collab-escalation-banner">
                <span>⬆️ Escalated to Rawy</span>
              </div>
            ` : ''}
          </div>
        `;
      }
      
      html += '</div>';
    }
    
    html += '</div>';
    
    incrementalUpdate(container, html, 'collabs');
  } catch (err) {
    if (previousState.collabs === null) {
      container.innerHTML = `<div class="error-state">Error loading collaborations: ${err.message}</div>`;
    }
  }
}

function openCollabDetail(collabId) {
  currentCollabId = collabId;
  previousState.collabDetail = null;
  const content = document.getElementById('content');
  renderCollabDetail(content, collabId);
}

function closeCollabDetail() {
  currentCollabId = null;
  previousState.collabDetail = null;
  const content = document.getElementById('content');
  renderCollabs(content);
}

async function renderCollabDetail(container, collabId) {
  try {
    const response = await fetch(`${API_BASE}/api/collabs/${collabId}?_t=${Date.now()}`);
    
    if (!response.ok) {
      throw new Error('Collaboration not found');
    }
    
    const collab = await response.json();
    
    const statusEmoji = collab.status === 'open' ? '🟢' : collab.status === 'escalated' ? '🟠' : '🔵';
    
    let html = '<div class="collab-detail-container">';
    
    // Back button
    html += `<button class="collabs-back-btn" onclick="closeCollabDetail()">← Back to collaborations</button>`;
    
    // Header
    html += `
      <div class="collab-detail-header">
        <div class="collab-detail-participants">
          <div class="collab-detail-agent">
            <span class="collab-avatar large ${collab.initiator}">${getAgentEmoji(collab.initiator)}</span>
            <span class="collab-agent-name">${collab.initiator}</span>
            <span class="collab-agent-role">Initiator</span>
          </div>
          <div class="collab-detail-connection">
            <div class="collab-connection-line"></div>
            <span class="collab-connection-status ${collab.status}">${statusEmoji}</span>
          </div>
          <div class="collab-detail-agent">
            <span class="collab-avatar large ${collab.tagged}">${getAgentEmoji(collab.tagged)}</span>
            <span class="collab-agent-name">${collab.tagged}</span>
            <span class="collab-agent-role">Tagged</span>
          </div>
        </div>
        
        ${collab.status === 'escalated' ? `
          <div class="collab-detail-escalation-banner">
            <span class="escalation-icon">⬆️</span>
            <div class="escalation-content">
              <span class="escalation-title">Escalated to Rawy</span>
              <span class="escalation-subtitle">Unresolved after 2 rounds of collaboration</span>
            </div>
          </div>
        ` : ''}
        
        <div class="collab-detail-topic">
          <span class="topic-label">Topic</span>
          <span class="topic-text">${escapeHtml(collab.topic)}</span>
        </div>
      </div>
    `;
    
    // Exchanges (iMessage-style bubbles)
    html += '<div class="collab-exchanges">';
    
    if (!collab.exchanges || collab.exchanges.length === 0) {
      html += '<div class="collab-no-exchanges">No exchanges yet</div>';
    } else {
      let currentRound = 0;
      
      for (const exchange of collab.exchanges) {
        const isInitiator = exchange.from === collab.initiator;
        const bubbleClass = isInitiator ? 'left' : 'right';
        const agentClass = exchange.from;
        const time = formatTime(exchange.timestamp);
        
        // Show round divider when round changes
        if (exchange.round !== currentRound) {
          currentRound = exchange.round;
          html += `
            <div class="collab-round-divider">
              <span class="round-badge">Round ${currentRound}/2</span>
            </div>
          `;
        }
        
        html += `
          <div class="collab-exchange ${bubbleClass}">
            <div class="collab-bubble ${bubbleClass} ${agentClass}">
              <div class="collab-bubble-header">
                <span class="collab-bubble-agent">${getAgentEmoji(exchange.from)} ${exchange.from}</span>
                <span class="collab-bubble-time">${time}</span>
              </div>
              <div class="collab-bubble-message">${escapeHtml(exchange.message)}</div>
            </div>
          </div>
        `;
      }
    }
    
    html += '</div>';
    
    // Action buttons
    if (collab.status === 'open' || collab.status === 'escalated') {
      html += `
        <div class="collab-detail-actions">
          ${collab.status === 'escalated' ? `
            <button class="btn" onclick="updateCollabStatus('${collab.id}', 'resolved')">✓ Mark Resolved</button>
          ` : `
            <button class="btn" onclick="updateCollabStatus('${collab.id}', 'resolved')">✓ Resolve</button>
            <button class="btn" onclick="updateCollabStatus('${collab.id}', 'escalated')">⬆️ Escalate</button>
          `}
        </div>
      `;
    }
    
    html += '</div>';
    
    incrementalUpdate(container, html, 'collabDetail');
  } catch (err) {
    container.innerHTML = `
      <div class="error-state">
        Error loading collaboration: ${err.message}
        <br><br>
        <button class="btn" onclick="closeCollabDetail()">← Back to collaborations</button>
      </div>
    `;
  }
}

async function updateCollabStatus(collabId, status) {
  try {
    const resolution = status === 'resolved' ? 'resolved_by_user' : 'escalated_to_rawy';
    
    const response = await fetch(`${API_BASE}/api/collabs/${collabId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, resolution })
    });
    
    if (response.ok) {
      previousState.collabDetail = null;
      previousState.collabs = null;
      const content = document.getElementById('content');
      renderCollabDetail(content, collabId);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error updating collaboration: ${err.message}`);
  }
}

function showNewCollabModal() {
  const existingModal = document.getElementById('new-collab-modal');
  if (existingModal) existingModal.remove();
  
  const modal = document.createElement('div');
  modal.id = 'new-collab-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h3>Start New Collaboration</h3>
        <button class="modal-close" onclick="closeNewCollabModal()">×</button>
      </div>
      <form id="new-collab-form" onsubmit="submitNewCollab(event)">
        <div class="form-row">
          <div class="form-group">
            <label>Initiator *</label>
            <select name="initiator" required>
              <option value="">Select initiator...</option>
              <option value="dev">💻 Dev</option>
              <option value="scout">🔍 Scout</option>
              <option value="content">✍️ Content</option>
              <option value="ops">🔧 Ops</option>
            </select>
          </div>
          <div class="form-group">
            <label>Tagged Agent *</label>
            <select name="tagged" required>
              <option value="">Select agent...</option>
              <option value="dev">💻 Dev</option>
              <option value="scout">🔍 Scout</option>
              <option value="content">✍️ Content</option>
              <option value="ops">🔧 Ops</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Topic *</label>
          <input type="text" name="topic" required placeholder="What do you need help with?">
        </div>
        <div class="form-group">
          <label>Initial Message</label>
          <textarea name="message" rows="3" placeholder="Describe what you need help with..."></textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn" onclick="closeNewCollabModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Start Collaboration</button>
        </div>
      </form>
    </div>
  `;
  
  document.body.appendChild(modal);
}

function closeNewCollabModal() {
  const modal = document.getElementById('new-collab-modal');
  if (modal) modal.remove();
}

async function submitNewCollab(event) {
  event.preventDefault();
  
  const form = event.target;
  const formData = new FormData(form);
  
  const collabData = {
    initiator: formData.get('initiator'),
    tagged: formData.get('tagged'),
    topic: formData.get('topic'),
    message: formData.get('message')
  };
  
  try {
    const response = await fetch(`${API_BASE}/api/collabs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(collabData)
    });
    
    if (response.ok) {
      const result = await response.json();
      closeNewCollabModal();
      previousState.collabs = null;
      // Open the new collab detail
      openCollabDetail(result.collab.id);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error creating collaboration: ${err.message}`);
  }
}

// =========================================
// VIRTUAL OFFICE ENHANCEMENTS FOR COLLABS
// =========================================

// Store active collabs for office view
let officeActiveCollabs = [];

// Enhanced renderOffice that fetches and displays active collabs
async function renderOfficeWithCollabs(container) {
  // First render the base office
  await renderOfficeBase(container);
  
  // Then fetch and overlay active collabs
  try {
    const response = await fetch(`${API_BASE}/api/collabs/active?_t=${Date.now()}`);
    const data = await response.json();
    officeActiveCollabs = data.active || [];
    
    // Add collaboration overlays to the office scene
    updateOfficeCollabVisuals();
  } catch (err) {
    console.error('Failed to load active collabs for office:', err);
  }
}

function updateOfficeCollabVisuals() {
  const scene = document.getElementById('office-scene');
  if (!scene) return;
  
  // Remove existing collab lines
  document.querySelectorAll('.collab-connection-line').forEach(el => el.remove());
  document.querySelectorAll('.agent-desk').forEach(el => {
    el.classList.remove('has-active-collab', 'is-pinged');
  });
  
  for (const collab of officeActiveCollabs) {
    const initiatorDesk = scene.querySelector(`.agent-desk[data-agent="${collab.initiator}"]`);
    const taggedDesk = scene.querySelector(`.agent-desk[data-agent="${collab.tagged}"]`);
    
    if (initiatorDesk && taggedDesk) {
      // Mark desks as having active collab
      initiatorDesk.classList.add('has-active-collab');
      taggedDesk.classList.add('has-active-collab', 'is-pinged');
      
      // Add animated dotted line between desks
      const line = document.createElement('div');
      line.className = `collab-connection-line ${collab.status}`;
      
      // Calculate positions (simplified - in real implementation would use getBoundingClientRect)
      const positions = {
        scout: { x: 160, y: 130 },
        content: { x: 840, y: 130 },
        dev: { x: 160, y: 470 },
        ops: { x: 840, y: 470 }
      };
      
      const start = positions[collab.initiator];
      const end = positions[collab.tagged];
      
      if (start && end) {
        const length = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
        const angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI;
        
        line.style.cssText = `
          position: absolute;
          left: ${start.x}px;
          top: ${start.y}px;
          width: ${length}px;
          height: 2px;
          transform: rotate(${angle}deg);
          transform-origin: left center;
          pointer-events: none;
          z-index: 5;
        `;
        
        scene.appendChild(line);
      }
    }
  }
}

// ========== ANALYTICS VIEW (Incremental) ==========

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
    
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">✅ Tasks This Week</div>
        <div class="kpi-card-value">${kpis.tasksThisWeek}</div>
        <div class="kpi-card-subtitle">Completed tasks</div>
      </div>
    `;
    
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">🤖 Active Agents</div>
        <div class="kpi-card-value">${kpis.activeAgents}</div>
        <div class="kpi-card-subtitle">In last 24 hours</div>
      </div>
    `;
    
    html += `
      <div class="kpi-card">
        <div class="kpi-card-header">🔍 Leads Found</div>
        <div class="kpi-card-value">${kpis.leadsFound}</div>
        <div class="kpi-card-subtitle">Scout reports this week</div>
      </div>
    `;
    
    html += '</div>';
    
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
            <span class="sessions-stat-value">${data.sessionsToday.dev || 0} <small style="color: var(--text-tertiary); font-size: 0.7rem;">today</small> / ${data.sessionsThisWeek.dev || 0} <small style="color: var(--text-tertiary); font-size: 0.7rem;">week</small></span>
          </div>
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent scout"></span> Scout</span>
            <span class="sessions-stat-value">${data.sessionsToday.scout || 0} <small style="color: var(--text-tertiary); font-size: 0.7rem;">today</small> / ${data.sessionsThisWeek.scout || 0} <small style="color: var(--text-tertiary); font-size: 0.7rem;">week</small></span>
          </div>
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent content"></span> Content</span>
            <span class="sessions-stat-value">${data.sessionsToday.content || 0} <small style="color: var(--text-tertiary); font-size: 0.7rem;">today</small> / ${data.sessionsThisWeek.content || 0} <small style="color: var(--text-tertiary); font-size: 0.7rem;">week</small></span>
          </div>
        </div>
      </div>
    `;
    
    // Tokens
    html += `
      <div class="analytics-card">
        <div class="analytics-card-header">
          <span class="analytics-card-icon">🪙</span>
          Tokens
        </div>
        <div class="sessions-stats">
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent dev"></span> Dev</span>
            <span class="sessions-stat-value">${((data.totalTokens.dev || 0) / 1000).toFixed(1)}k</span>
          </div>
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent scout"></span> Scout</span>
            <span class="sessions-stat-value">${((data.totalTokens.scout || 0) / 1000).toFixed(1)}k</span>
          </div>
          <div class="sessions-stat-row">
            <span class="sessions-stat-label"><span class="sessions-stat-agent content"></span> Content</span>
            <span class="sessions-stat-value">${((data.totalTokens.content || 0) / 1000).toFixed(1)}k</span>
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
    
    html += '</div>';
    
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
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    
    html += '</div>';
    
    incrementalUpdate(container, html, 'analytics');
  } catch (err) {
    if (previousState.analytics === null) {
      container.innerHTML = `<div class="error-state">Error loading analytics: ${err.message}</div>`;
    }
  }
}

// ========== MEETINGS VIEW ==========

async function renderMeetings(container) {
  // If we have a selected meeting, show transcript
  if (currentMeetingDate) {
    return renderMeetingTranscript(container, currentMeetingDate);
  }
  
  try {
    const response = await fetch(`${API_BASE}/api/meetings?_t=${Date.now()}`);
    const data = await response.json();
    
    if (!data.meetings || data.meetings.length === 0) {
      incrementalUpdate(container, `
        <div class="meetings-empty">
          <div class="meetings-empty-icon">🤝</div>
          <h3>No meetings yet</h3>
          <p>Meeting transcripts will appear here</p>
        </div>
      `, 'meetings');
      return;
    }
    
    let html = '<div class="meetings-container">';
    html += '<div class="meeting-list">';
    
    for (const meeting of data.meetings) {
      const participantEmojis = {
        rawy: '⚙️',
        dev: '💻',
        scout: '🔍',
        content: '✍️',
        ops: '🔧'
      };
      
      html += `
        <div class="meeting-card" onclick="openMeetingTranscript('${meeting.date}')">
          <div class="meeting-card-header">
            <span class="meeting-card-type">${meeting.type}</span>
            <span class="meeting-card-date">${formatDate(meeting.date)}</span>
          </div>
          <div class="meeting-card-topic">${escapeHtml(meeting.topic)}</div>
          <div class="meeting-card-meta">
            <div class="meeting-card-participants">
              ${meeting.participants.map(p => `
                <span class="meeting-card-participant" title="${p}">${participantEmojis[p] || '👤'}</span>
              `).join('')}
            </div>
            <div class="meeting-card-stats">
              <span class="meeting-card-stat"><strong>${meeting.turnCount}</strong> turns</span>
              <span class="meeting-card-stat"><strong>${meeting.actionItemCount}</strong> actions</span>
              <span class="meeting-card-stat"><strong>${meeting.insightCount}</strong> insights</span>
            </div>
          </div>
        </div>
      `;
    }
    
    html += '</div></div>';
    
    incrementalUpdate(container, html, 'meetings');
  } catch (err) {
    if (previousState.meetings === null) {
      container.innerHTML = `<div class="error-state">Error loading meetings: ${err.message}</div>`;
    }
  }
}

function openMeetingTranscript(date) {
  currentMeetingDate = date;
  previousState.meetingTranscript = null;
  const content = document.getElementById('content');
  renderMeetingTranscript(content, date);
}

function closeMeetingTranscript() {
  currentMeetingDate = null;
  previousState.meetingTranscript = null;
  const content = document.getElementById('content');
  renderMeetings(content);
}

async function renderMeetingTranscript(container, date) {
  try {
    const response = await fetch(`${API_BASE}/api/meetings/${date}?_t=${Date.now()}`);
    
    if (!response.ok) {
      throw new Error('Meeting not found');
    }
    
    const meeting = await response.json();
    
    const agentEmojis = {
      rawy: '⚙️',
      dev: '💻',
      scout: '🔍',
      content: '✍️',
      ops: '🔧'
    };
    
    let html = '<div class="meeting-transcript-container">';
    
    // Back button
    html += `<button class="meetings-back-btn" onclick="closeMeetingTranscript()">← Back to meetings</button>`;
    
    // Header
    html += `
      <div class="meeting-transcript-header">
        <button class="meeting-transcript-close" onclick="closeMeetingTranscript()">×</button>
        <div class="meeting-transcript-label">${meeting.type} <span>• ${meeting.turns.length} turns</span></div>
        <h2 class="meeting-transcript-topic">${escapeHtml(meeting.topic)}</h2>
        <div class="meeting-transcript-participants">
          ${meeting.participants.map(p => `
            <span class="participant-badge ${p}">
              <span class="dot"></span>
              ${p.charAt(0).toUpperCase() + p.slice(1)}
            </span>
          `).join('')}
        </div>
      </div>
    `;
    
    // Conversation turns
    html += '<div class="meeting-transcript-body">';
    for (const turn of meeting.turns) {
      html += `
        <div class="meeting-turn">
          <div class="turn-avatar ${turn.agent}">${agentEmojis[turn.agent] || '👤'}</div>
          <div class="turn-content">
            <div class="turn-header">
              <span class="turn-agent ${turn.agent}">${turn.agent}</span>
              <span class="turn-number">Turn ${turn.turn}</span>
            </div>
            <div class="turn-message">${escapeHtml(turn.message)}</div>
          </div>
        </div>
      `;
    }
    html += '</div>';
    
    // Takeaways
    if (meeting.takeaways) {
      html += `
        <div class="meeting-takeaways">
          <div class="meeting-section-header">■ Takeaways <span>What came out of this conversation</span></div>
          <div class="meeting-takeaways-text">${escapeHtml(meeting.takeaways)}</div>
        </div>
      `;
    }
    
    // Action Items
    if (meeting.actionItems && meeting.actionItems.length > 0) {
      html += `
        <div class="meeting-action-items">
          <div class="meeting-section-header">⚡ ACTION ITEMS (${meeting.actionItems.length})</div>
          ${meeting.actionItems.map(item => `
            <div class="action-item-card">
              <div class="action-item-dot ${item.assignee}"></div>
              <div class="action-item-content">
                <div class="action-item-text">${escapeHtml(item.task)}</div>
                <div class="action-item-meta">Assigned to ${item.assignee} • ${item.type}</div>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }
    
    // Insights
    if (meeting.insights && meeting.insights.length > 0) {
      html += `
        <div class="meeting-insights">
          <div class="meeting-section-header">🧠 INSIGHTS (${meeting.insights.length})</div>
          ${meeting.insights.map(insight => `
            <div class="insight-card">
              <div class="insight-dot ${insight.source}"></div>
              <div class="insight-content">
                <div class="insight-text">${escapeHtml(insight.text)}</div>
                <div class="insight-meta">
                  ${insight.source} • ${insight.type} • <span class="insight-confidence">${insight.confidence}% confidence</span>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }
    
    html += '</div>';
    
    incrementalUpdate(container, html, 'meetingTranscript');
  } catch (err) {
    container.innerHTML = `
      <div class="error-state">
        Error loading meeting: ${err.message}
        <br><br>
        <button class="btn" onclick="closeMeetingTranscript()">← Back to meetings</button>
      </div>
    `;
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

function getAgentEmoji(agent) {
  const emojis = {
    dev: '💻',
    scout: '🔍',
    content: '✍️',
    rawy: '⚙️',
    marco: '👔',
    unassigned: '❓',
    main: '⚙️',
    ops: '🔧'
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

// Auto-refresh with smart polling intervals
function startAutoRefresh() {
  if (refreshInterval) clearInterval(refreshInterval);
  if (countdownInterval) clearInterval(countdownInterval);
  
  // Main refresh every 60 seconds
  refreshInterval = setInterval(() => {
    console.log('[Auto-refresh] Incremental update for view:', currentView);
    loadView(currentView, true);
    resetCountdown();
  }, 60000);
  
  // Office view gets more frequent agent status updates (every 10s)
  setInterval(() => {
    if (currentView === 'office') {
      renderAgentStatusPanel();
      // Trigger incremental office update without full re-render
      const content = document.getElementById('content');
      if (content) renderOffice(content);
    }
  }, 10000);
  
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

// Render Agent Status Panel (incremental)
async function renderAgentStatusPanel() {
  try {
    const response = await fetch(`${API_BASE}/api/agent-status?_t=${Date.now()}`);
    const statuses = await response.json();
    
    // Skip if no change
    const statusJSON = JSON.stringify(statuses);
    if (previousState.agentStatus === statusJSON) return;
    previousState.agentStatus = statusJSON;
    
    const existingPanel = document.getElementById('agent-status-panel');
    if (!existingPanel) return;
    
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
      // Clear caches to force refresh
      previousState.tasks = null;
      previousState.dashboard = null;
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
      previousState.tasks = null;
      loadView('tasks', true);
    } else {
      const error = await response.json();
      alert(`Error: ${error.error}`);
    }
  } catch (err) {
    alert(`Error creating task: ${err.message}`);
  }
}
