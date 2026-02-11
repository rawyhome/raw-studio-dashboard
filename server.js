const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const app = express();
const PORT = 3847;

// ===========================================
// SSE (Server-Sent Events) Infrastructure
// ===========================================

// Store active SSE connections
const sseClients = new Set();

/**
 * Broadcast an event to all connected SSE clients
 * @param {string} eventType - The event type/name
 * @param {Object} data - The event data (will be JSON serialized)
 */
function broadcast(eventType, data) {
  const message = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach(client => {
    try {
      client.write(message);
    } catch (err) {
      // Client disconnected, will be cleaned up on next heartbeat
      console.error(`Error broadcasting to client: ${err.message}`);
    }
  });
}

/**
 * Send a heartbeat/ping to all connected clients to keep connections alive
 */
function sendHeartbeat() {
  const heartbeatMessage = `event: heartbeat\ndata: ${JSON.stringify({ timestamp: Date.now() })}\n\n`;
  sseClients.forEach(client => {
    try {
      client.write(heartbeatMessage);
    } catch (err) {
      // Client disconnected, will be cleaned up
      console.error(`Error sending heartbeat to client: ${err.message}`);
    }
  });
}

// Start heartbeat interval (30 seconds)
const heartbeatInterval = setInterval(sendHeartbeat, 30000);

// SSE endpoint - Main event stream
app.get('/api/events', (req, res) => {
  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering if present
  
  // Send initial connection confirmation
  res.write(`event: connected\ndata: ${JSON.stringify({ clientId: Date.now() })}\n\n`);
  
  // Add client to tracking set
  sseClients.add(res);
  console.log(`SSE client connected. Total clients: ${sseClients.size}`);
  
  // Handle client disconnect
  req.on('close', () => {
    sseClients.delete(res);
    console.log(`SSE client disconnected. Total clients: ${sseClients.size}`);
  });
  
  // Handle errors
  req.on('error', (err) => {
    console.error(`SSE client error: ${err.message}`);
    sseClients.delete(res);
  });
});

// Export broadcast function for use by other modules
module.exports = { app, broadcast, sseClients, sendHeartbeat };

// ===========================================
// Memory Watcher - Watch agent memory folders
// ===========================================

const { initializeWatchers, closeAllWatchers, getWatcherCount } = require('./memoryWatcher');

// Export memory watcher controls for testing (initialized later)
let memoryWatchers;

// Disable caching for all API routes
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

const WORKSPACE_ROOT = '/Users/rawy/.openclaw/workspace';
const MEETINGS_DIR = path.join(WORKSPACE_ROOT, 'meetings');
const COLLABS_DIR = path.join(WORKSPACE_ROOT, 'collabs');
const AGENT_WORKSPACES = {
  dev: '/Users/rawy/.openclaw/workspace-dev',
  scout: '/Users/rawy/.openclaw/workspace-scout',
  content: '/Users/rawy/.openclaw/workspace-content',
  ops: '/Users/rawy/.openclaw/workspace-ops',
  atlas: '/Users/rawy/.openclaw/workspace-atlas',
  ledger: '/Users/rawy/.openclaw/workspace-ledger',
  rawy: '/Users/rawy/.openclaw/workspace'
};

// Initialize memory watchers for all agent workspaces
memoryWatchers = initializeWatchers(AGENT_WORKSPACES, broadcast);
console.log(`[Server] Initialized ${getWatcherCount()} memory watchers`);

// ===========================================
// Tasks Watcher - Watch tasks.json for changes
// ===========================================

const { initializeTasksWatcher, closeTasksWatcher } = require('./tasksWatcher');

// Export tasks watcher controls for testing
let tasksWatcher;

// Initialize tasks watcher
const TASKS_PATH = path.join(WORKSPACE_ROOT, 'tasks.json');
tasksWatcher = initializeTasksWatcher(TASKS_PATH, broadcast);
console.log('[Server] Initialized tasks watcher');

// Export tasks watcher for testing
module.exports.tasksWatcher = tasksWatcher;
module.exports.closeTasksWatcher = closeTasksWatcher;

// ===========================================
// Collabs Watcher - Watch collabs directory for changes
// ===========================================

const { initializeCollabsWatcher, closeCollabsWatcher } = require('./collabsWatcher');

let collabsWatcher;

// Initialize collabs watcher
collabsWatcher = initializeCollabsWatcher(COLLABS_DIR, broadcast);
console.log('[Server] Initialized collabs watcher');

// Export collabs watcher for testing
module.exports.collabsWatcher = collabsWatcher;
module.exports.closeCollabsWatcher = closeCollabsWatcher;

// ===========================================
// Meetings Watcher - Watch meetings directory for changes
// ===========================================

const { initializeMeetingsWatcher, closeMeetingsWatcher } = require('./meetingsWatcher');

let meetingsWatcher;

// Initialize meetings watcher
meetingsWatcher = initializeMeetingsWatcher(MEETINGS_DIR, broadcast);
console.log('[Server] Initialized meetings watcher');

// Export meetings watcher for testing
module.exports.meetingsWatcher = meetingsWatcher;
module.exports.closeMeetingsWatcher = closeMeetingsWatcher;

// Export memory watcher for testing
module.exports.memoryWatchers = memoryWatchers;

// Session paths for Team Chat
const SESSION_PATHS = {
  dev: '/Users/rawy/.openclaw/agents/dev/sessions',
  scout: '/Users/rawy/.openclaw/agents/scout/sessions',
  content: '/Users/rawy/.openclaw/agents/content/sessions',
  main: '/Users/rawy/.openclaw/agents/main/sessions',
  atlas: '/Users/rawy/.openclaw/agents/atlas/sessions',
  ledger: '/Users/rawy/.openclaw/agents/ledger/sessions'
};

// Agent session paths for status monitoring
const AGENT_SESSION_PATHS = {
  dev: '/Users/rawy/.openclaw/agents/dev/sessions',
  scout: '/Users/rawy/.openclaw/agents/scout/sessions',
  content: '/Users/rawy/.openclaw/agents/content/sessions',
  ops: '/Users/rawy/.openclaw/agents/ops/sessions',
  atlas: '/Users/rawy/.openclaw/agents/atlas/sessions',
  ledger: '/Users/rawy/.openclaw/agents/ledger/sessions',
  rawy: '/Users/rawy/.openclaw/agents/main/sessions'
};

// Analytics data storage
const ANALYTICS_CACHE = {
  data: null,
  timestamp: 0,
  ttl: 30000 // 30 seconds cache
};

app.use(express.static('public'));
app.use(express.json());

// API: Get agent status (live status panel)
app.get('/api/agent-status', (req, res) => {
  try {
    const FIVE_MINUTES = 5 * 60 * 1000;
    const now = Date.now();
    const statuses = {};
    
    for (const [agent, sessionsPath] of Object.entries(AGENT_SESSION_PATHS)) {
      let status = 'idle';
      let lastActive = null;
      let lastActiveMinutes = null;
      
      try {
        if (fs.existsSync(sessionsPath)) {
          const files = fs.readdirSync(sessionsPath)
            .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'));
          
          let mostRecentMtime = 0;
          
          for (const file of files) {
            const filePath = path.join(sessionsPath, file);
            try {
              const stats = fs.statSync(filePath);
              if (stats.mtimeMs > mostRecentMtime) {
                mostRecentMtime = stats.mtimeMs;
              }
            } catch (e) {
              // Skip problematic files
            }
          }
          
          if (mostRecentMtime > 0) {
            const timeSinceLastActivity = now - mostRecentMtime;
            lastActive = new Date(mostRecentMtime).toISOString();
            lastActiveMinutes = Math.floor(timeSinceLastActivity / 60000);
            
            if (timeSinceLastActivity < FIVE_MINUTES) {
              status = 'working';
            }
          }
        }
      } catch (e) {
        status = 'error';
      }
      
      statuses[agent] = {
        status,
        lastActive,
        lastActiveMinutes: lastActiveMinutes !== null ? lastActiveMinutes : null
      };
    }
    
    res.json(statuses);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load agent status', details: err.message });
  }
});

// API: Get detailed agent information (for expanded card view)
app.get('/api/agents/:name/details', (req, res) => {
  try {
    const agentName = req.params.name;
    
    // Validate agent name
    if (!AGENT_WORKSPACES[agentName]) {
      return res.status(404).json({ error: 'Agent not found' });
    }
    
    const result = {
      agent: agentName,
      tasks: [],
      collabs: {
        initiated: [],
        helped: []
      },
      lastActivity: null
    };
    
    // Load all tasks for this agent
    try {
      const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
      if (fs.existsSync(tasksPath)) {
        const tasksData = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));
        result.tasks = (tasksData.tasks || [])
          .filter(t => t.assignee === agentName)
          .sort((a, b) => new Date(b.created || 0) - new Date(a.created || 0));
      }
    } catch (e) {
      console.error('Error loading tasks for agent details:', e);
    }
    
    // Load collaborations
    try {
      if (fs.existsSync(COLLABS_DIR)) {
        const files = fs.readdirSync(COLLABS_DIR)
          .filter(f => f.endsWith('.json') && f.startsWith('collab-'));
        
        for (const file of files) {
          try {
            const content = fs.readFileSync(path.join(COLLABS_DIR, file), 'utf8');
            const collab = JSON.parse(content);
            
            // Check if this agent is the initiator
            if (collab.initiator === agentName) {
              const firstExchange = collab.exchanges && collab.exchanges.length > 0 ? collab.exchanges[0] : null;
              const lastExchange = collab.exchanges && collab.exchanges.length > 0 ? collab.exchanges[collab.exchanges.length - 1] : null;
              result.collabs.initiated.push({
                id: collab.id,
                topic: collab.topic,
                status: collab.status,
                tagged: collab.tagged,
                created: collab.created,
                exchangesCount: collab.exchanges ? collab.exchanges.length : 0,
                exchanges: collab.exchanges || [],
                firstExchange,
                lastExchange
              });
            }

            // Check if this agent was tagged/helped (the responder)
            if (collab.tagged === agentName) {
              const firstExchange = collab.exchanges && collab.exchanges.length > 0 ? collab.exchanges[0] : null;
              const lastExchange = collab.exchanges && collab.exchanges.length > 0 ? collab.exchanges[collab.exchanges.length - 1] : null;
              result.collabs.helped.push({
                id: collab.id,
                topic: collab.topic,
                status: collab.status,
                initiator: collab.initiator,
                created: collab.created,
                exchangesCount: collab.exchanges ? collab.exchanges.length : 0,
                exchanges: collab.exchanges || [],
                firstExchange,
                lastExchange
              });
            }
          } catch (e) {
            // Skip problematic files
          }
        }
        
        // Sort by created date
        result.collabs.initiated.sort((a, b) => new Date(b.created) - new Date(a.created));
        result.collabs.helped.sort((a, b) => new Date(b.created) - new Date(a.created));
      }
    } catch (e) {
      console.error('Error loading collabs for agent details:', e);
    }
    
    // Get last activity from memory files
    try {
      const workspacePath = AGENT_WORKSPACES[agentName];
      const memoryPath = path.join(workspacePath, 'memory');
      
      if (fs.existsSync(memoryPath)) {
        const files = fs.readdirSync(memoryPath)
          .filter(f => f.endsWith('.md'))
          .map(f => {
            try {
              const stats = fs.statSync(path.join(memoryPath, f));
              return { file: f, mtime: stats.mtime };
            } catch (e) {
              return null;
            }
          })
          .filter(f => f !== null)
          .sort((a, b) => b.mtime - a.mtime);
        
        if (files.length > 0) {
          result.lastActivity = files[0].mtime.toISOString();
        }
      }
    } catch (e) {
      console.error('Error loading memory for agent details:', e);
    }
    
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load agent details', details: err.message });
  }
});

// API: Get approval queue count (for sidebar badge)
app.get('/api/approvals/count', (req, res) => {
  try {
    const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
    const data = fs.readFileSync(tasksPath, 'utf8');
    const tasksData = JSON.parse(data);
    
    const count = tasksData.tasks.filter(t => t.status === 'needs-approval').length;
    res.json({ count });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load approval count', details: err.message });
  }
});

// API: Get agent performance stats
app.get('/api/agent-stats', (req, res) => {
  try {
    const stats = {};
    
    for (const [agent, sessionsPath] of Object.entries(AGENT_SESSION_PATHS)) {
      let tasksCompleted = 0;
      let totalRuntime = 0;
      let runtimeCount = 0;
      let successfulSessions = 0;
      let totalSessions = 0;
      
      try {
        if (fs.existsSync(sessionsPath)) {
          const files = fs.readdirSync(sessionsPath)
            .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'));
          
          tasksCompleted = files.length;
          
          for (const file of files) {
            const filePath = path.join(sessionsPath, file);
            try {
              const content = fs.readFileSync(filePath, 'utf8');
              const lines = content.split('\n').filter(l => l.trim());
              
              let firstTimestamp = null;
              let lastTimestamp = null;
              let hasAssistantMessage = false;
              
              for (const line of lines) {
                try {
                  const entry = JSON.parse(line);
                  
                  if (entry.type === 'message' && entry.message) {
                    const msg = entry.message;
                    const entryTime = entry.timestamp ? new Date(entry.timestamp).getTime() : null;
                    
                    if (entryTime) {
                      if (!firstTimestamp || entryTime < firstTimestamp) {
                        firstTimestamp = entryTime;
                      }
                      if (!lastTimestamp || entryTime > lastTimestamp) {
                        lastTimestamp = entryTime;
                      }
                    }
                    
                    if (msg.role === 'assistant') {
                      hasAssistantMessage = true;
                    }
                  }
                } catch (e) {
                  // Skip malformed lines
                }
              }
              
              if (firstTimestamp && lastTimestamp && lastTimestamp > firstTimestamp) {
                const runtime = (lastTimestamp - firstTimestamp) / 1000;
                totalRuntime += runtime;
                runtimeCount++;
              }
              
              totalSessions++;
              if (hasAssistantMessage) {
                successfulSessions++;
              }
            } catch (e) {
              // Skip problematic files
            }
          }
        }
      } catch (e) {
        // Agent directory doesn't exist
      }
      
      const avgRuntime = runtimeCount > 0 ? Math.round(totalRuntime / runtimeCount) : 0;
      const successRate = totalSessions > 0 ? Math.round((successfulSessions / totalSessions) * 100) : 0;
      
      let score = 0;
      if (totalSessions > 0) {
        const tasksScore = Math.min(tasksCompleted * 10, 100) * 0.4;
        const successScore = successRate * 0.3;
        const efficiencyScore = avgRuntime > 0 ? Math.max(0, Math.min(100, (300 - avgRuntime) / 3)) * 0.3 : 50;
        score = Math.round(tasksScore + successScore + efficiencyScore);
      }
      
      stats[agent] = {
        tasksCompleted,
        avgRuntime,
        successRate,
        score,
        totalSessions
      };
    }
    
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load agent stats', details: err.message });
  }
});

// API: Get analytics data
app.get('/api/analytics', (req, res) => {
  try {
    // Simple caching to avoid re-reading all session files on every request
    const now = Date.now();
    if (ANALYTICS_CACHE.data && (now - ANALYTICS_CACHE.timestamp) < ANALYTICS_CACHE.ttl) {
      return res.json(ANALYTICS_CACHE.data);
    }

    const analytics = {
      today: new Date().toISOString().split('T')[0],
      sessionsToday: {},
      sessionsThisWeek: {},
      totalTokens: {},
      tasksPerDay: [],
      agentComparison: []
    };

    const agents = ['dev', 'scout', 'content', 'ops'];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekStart = new Date(today);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Start of week (Sunday)

    // Initialize last 7 days for tasks chart
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      analytics.tasksPerDay.push({
        date: d.toISOString().split('T')[0],
        day: d.toLocaleDateString('en-US', { weekday: 'short' }),
        count: 0
      });
    }

    // Process each agent's sessions
    for (const agent of agents) {
      const sessionsPath = AGENT_SESSION_PATHS[agent];
      analytics.sessionsToday[agent] = 0;
      analytics.sessionsThisWeek[agent] = 0;
      analytics.totalTokens[agent] = 0;

      let agentStats = {
        agent,
        sessions: 0,
        totalRuntime: 0,
        successfulSessions: 0,
        score: 0
      };

      try {
        if (fs.existsSync(sessionsPath)) {
          const files = fs.readdirSync(sessionsPath)
            .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'));

          for (const file of files) {
            const filePath = path.join(sessionsPath, file);
            try {
              const stats = fs.statSync(filePath);
              const sessionDate = new Date(stats.mtime);
              sessionDate.setHours(0, 0, 0, 0);

              // Count sessions today
              if (sessionDate.getTime() === today.getTime()) {
                analytics.sessionsToday[agent]++;
              }

              // Count sessions this week
              if (sessionDate >= weekStart) {
                analytics.sessionsThisWeek[agent]++;
              }

              // Read file content for tokens and runtime
              const content = fs.readFileSync(filePath, 'utf8');
              const lines = content.split('\n').filter(l => l.trim());

              let charCount = 0;
              let firstTimestamp = null;
              let lastTimestamp = null;
              let hasAssistantMessage = false;

              for (const line of lines) {
                try {
                  const entry = JSON.parse(line);

                  if (entry.type === 'message' && entry.message) {
                    const msg = entry.message;
                    const text = typeof msg.content === 'string' 
                      ? msg.content 
                      : JSON.stringify(msg.content);
                    charCount += text.length;

                    const entryTime = entry.timestamp ? new Date(entry.timestamp).getTime() : null;
                    if (entryTime) {
                      if (!firstTimestamp || entryTime < firstTimestamp) {
                        firstTimestamp = entryTime;
                      }
                      if (!lastTimestamp || entryTime > lastTimestamp) {
                        lastTimestamp = entryTime;
                      }
                    }

                    if (msg.role === 'assistant') {
                      hasAssistantMessage = true;
                    }
                  }
                } catch (e) {
                  // Skip malformed lines
                }
              }

              // Estimate tokens (4 chars ≈ 1 token)
              analytics.totalTokens[agent] += Math.round(charCount / 4);

              agentStats.sessions++;
              if (firstTimestamp && lastTimestamp) {
                agentStats.totalRuntime += (lastTimestamp - firstTimestamp) / 1000;
              }
              if (hasAssistantMessage) {
                agentStats.successfulSessions++;
              }

              // Count tasks per day from session dates
              const dayKey = stats.mtime.toISOString().split('T')[0];
              const dayEntry = analytics.tasksPerDay.find(d => d.date === dayKey);
              if (dayEntry) {
                dayEntry.count++;
              }
            } catch (e) {
              // Skip problematic files
            }
          }
        }
      } catch (e) {
        // Directory doesn't exist
      }

      // Calculate agent comparison metrics
      const avgRuntime = agentStats.sessions > 0 
        ? Math.round(agentStats.totalRuntime / agentStats.sessions) 
        : 0;
      const successRate = agentStats.sessions > 0 
        ? Math.round((agentStats.successfulSessions / agentStats.sessions) * 100) 
        : 0;
      
      // Calculate score (same formula as agent-stats)
      let score = 0;
      if (agentStats.sessions > 0) {
        const tasksScore = Math.min(agentStats.sessions * 10, 100) * 0.4;
        const successScore = successRate * 0.3;
        const efficiencyScore = avgRuntime > 0 
          ? Math.max(0, Math.min(100, (300 - avgRuntime) / 3)) * 0.3 
          : 50;
        score = Math.round(tasksScore + successScore + efficiencyScore);
      }

      analytics.agentComparison.push({
        agent,
        sessions: agentStats.sessions,
        avgRuntime,
        successRate,
        score
      });
    }

    // Cache the results
    ANALYTICS_CACHE.data = analytics;
    ANALYTICS_CACHE.timestamp = now;

    res.json(analytics);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load analytics', details: err.message });
  }
});

// API: Get KPI data
app.get('/api/kpis', (req, res) => {
  try {
    // Read kpis.json
    const kpisPath = path.join(WORKSPACE_ROOT, 'kpis.json');
    let kpis = { revenue: 0, target: 5000, currency: 'EUR' };
    try {
      if (fs.existsSync(kpisPath)) {
        kpis = JSON.parse(fs.readFileSync(kpisPath, 'utf8'));
      }
    } catch (e) {
      // Use defaults
    }

    // Count tasks done this week
    let tasksThisWeek = 0;
    try {
      const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
      if (fs.existsSync(tasksPath)) {
        const tasksData = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));
        const today = new Date();
        const weekStart = new Date(today);
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        weekStart.setHours(0, 0, 0, 0);

        tasksThisWeek = tasksData.tasks.filter(t => {
          if (t.status !== 'done') return false;
          if (!t.created) return false;
          const taskDate = new Date(t.created);
          return taskDate >= weekStart;
        }).length;
      }
    } catch (e) {
      // Ignore
    }

    // Count active agents (sessions in last 24h)
    let activeAgents = 0;
    const ONE_DAY = 24 * 60 * 60 * 1000;
    const now = Date.now();

    for (const sessionsPath of Object.values(AGENT_SESSION_PATHS)) {
      try {
        if (fs.existsSync(sessionsPath)) {
          const files = fs.readdirSync(sessionsPath)
            .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'));
          
          for (const file of files) {
            const filePath = path.join(sessionsPath, file);
            try {
              const stats = fs.statSync(filePath);
              if (now - stats.mtimeMs < ONE_DAY) {
                activeAgents++;
                break; // Count each agent only once
              }
            } catch (e) {
              // Skip
            }
          }
        }
      } catch (e) {
        // Ignore
      }
    }

    // Count scout reports this week
    let leadsFound = 0;
    try {
      const reportsPath = path.join(WORKSPACE_ROOT, 'docs/research/scout-reports');
      if (fs.existsSync(reportsPath)) {
        const files = fs.readdirSync(reportsPath);
        const today = new Date();
        const weekStart = new Date(today);
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        weekStart.setHours(0, 0, 0, 0);

        for (const file of files) {
          if (file.endsWith('.md')) {
            const filePath = path.join(reportsPath, file);
            try {
              const stats = fs.statSync(filePath);
              if (stats.mtime >= weekStart) {
                leadsFound++;
              }
            } catch (e) {
              // Skip
            }
          }
        }
      }
    } catch (e) {
      // Ignore
    }

    res.json({
      revenue: kpis.revenue,
      target: kpis.target,
      currency: kpis.currency || 'EUR',
      tasksThisWeek,
      activeAgents,
      leadsFound
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load KPIs', details: err.message });
  }
});

// API: Get tasks
app.get('/api/tasks', (req, res) => {
  try {
    const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
    const data = fs.readFileSync(tasksPath, 'utf8');
    const tasks = JSON.parse(data);
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load tasks', details: err.message });
  }
});

// API: Create new task
app.post('/api/tasks', (req, res) => {
  try {
    const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
    const data = fs.readFileSync(tasksPath, 'utf8');
    const tasksData = JSON.parse(data);
    
    const { title, description, assignee, priority } = req.body;
    
    if (!title || !assignee || !priority) {
      return res.status(400).json({ error: 'Missing required fields: title, assignee, priority' });
    }
    
    const maxId = tasksData.tasks.reduce((max, t) => {
      const num = parseInt(t.id.replace('TASK-', ''));
      return Math.max(max, num);
    }, 0);
    const newId = `TASK-${String(maxId + 1).padStart(3, '0')}`;
    
    const newTask = {
      id: newId,
      title,
      description: description || '',
      assignee,
      priority,
      status: 'queued',
      created: new Date().toISOString().split('T')[0],
      deadline: null,
      result: null,
      approvalNeeded: false
    };
    
    tasksData.tasks.push(newTask);
    tasksData.lastUpdated = new Date().toISOString();
    tasksData.updatedBy = 'dashboard';
    
    fs.writeFileSync(tasksPath, JSON.stringify(tasksData, null, 2));
    
    res.status(201).json({ success: true, task: newTask });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create task', details: err.message });
  }
});

// API: Update task status
app.patch('/api/tasks/:id', (req, res) => {
  try {
    const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
    const data = fs.readFileSync(tasksPath, 'utf8');
    const tasksData = JSON.parse(data);
    
    const { status } = req.body;
    const taskId = req.params.id;
    
    if (!status) {
      return res.status(400).json({ error: 'Missing required field: status' });
    }
    
    const taskIndex = tasksData.tasks.findIndex(t => t.id === taskId);
    if (taskIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    tasksData.tasks[taskIndex].status = status;
    tasksData.tasks[taskIndex].lastUpdated = new Date().toISOString();
    tasksData.lastUpdated = new Date().toISOString();
    tasksData.updatedBy = 'dashboard';
    
    fs.writeFileSync(tasksPath, JSON.stringify(tasksData, null, 2));
    
    res.json({ success: true, task: tasksData.tasks[taskIndex] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task', details: err.message });
  }
});

// API: Get agent activity from all memory directories
app.get('/api/agent-activity', (req, res) => {
  const activities = [];
  
  for (const [agent, workspacePath] of Object.entries(AGENT_WORKSPACES)) {
    const memoryPath = path.join(workspacePath, 'memory');
    
    if (!fs.existsSync(memoryPath)) continue;
    
    const files = fs.readdirSync(memoryPath);
    
    for (const file of files) {
      if (file.endsWith('.md')) {
        const filePath = path.join(memoryPath, file);
        const content = fs.readFileSync(filePath, 'utf8');
        const stats = fs.statSync(filePath);
        
        const dateMatch = file.match(/(\d{4}-\d{2}-\d{2})/);
        const date = dateMatch ? dateMatch[1] : file;
        
        activities.push({
          agent,
          date,
          filename: file,
          content,
          lastModified: stats.mtime.toISOString(),
          size: stats.size
        });
      }
    }
  }
  
  activities.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.agent.localeCompare(b.agent);
  });
  
  res.json(activities);
});

// API: Get strategy (raw markdown)
app.get('/api/strategy', (req, res) => {
  try {
    const strategyPath = path.join(WORKSPACE_ROOT, 'strategy.md');
    const content = fs.readFileSync(strategyPath, 'utf8');
    res.json({ content });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load strategy', details: err.message });
  }
});

// API: Get strategy raw markdown (for editing)
app.get('/api/strategy/raw', (req, res) => {
  try {
    const strategyPath = path.join(WORKSPACE_ROOT, 'strategy.md');
    const content = fs.readFileSync(strategyPath, 'utf8');
    res.json({ content });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load strategy', details: err.message });
  }
});

// API: Save strategy markdown
app.put('/api/strategy', (req, res) => {
  try {
    const { content } = req.body;
    
    if (content === undefined) {
      return res.status(400).json({ error: 'Missing required field: content' });
    }
    
    const strategyPath = path.join(WORKSPACE_ROOT, 'strategy.md');
    fs.writeFileSync(strategyPath, content, 'utf8');
    
    // Return rendered HTML
    const html = marked(content);
    res.json({ success: true, html, content });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save strategy', details: err.message });
  }
});

// API: Get strategy (rendered HTML)
app.get('/api/strategy/html', (req, res) => {
  try {
    const strategyPath = path.join(WORKSPACE_ROOT, 'strategy.md');
    const content = fs.readFileSync(strategyPath, 'utf8');
    const html = marked(content);
    res.json({ html, content });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load strategy', details: err.message });
  }
});

// API: Get team chat - session transcripts
app.get('/api/team-chat', (req, res) => {
  try {
    const { agent: agentFilter } = req.query;
    const sessions = [];
    
    for (const [agent, sessionsPath] of Object.entries(SESSION_PATHS)) {
      // Skip if filtered to a specific agent
      if (agentFilter && agentFilter !== 'all' && agent !== agentFilter) {
        continue;
      }

      if (!fs.existsSync(sessionsPath)) continue;
      
      const files = fs.readdirSync(sessionsPath)
        .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'))
        .map(f => {
          const stat = fs.statSync(path.join(sessionsPath, f));
          return { file: f, mtime: stat.mtime };
        })
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 20);
      
      for (const { file, mtime } of files) {
        const filePath = path.join(sessionsPath, file);
        const sessionId = file.replace('.jsonl', '');
        
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const lines = content.split('\n').filter(l => l.trim());
          
          const allMessages = [];
          let sessionInfo = { timestamp: mtime.toISOString() };
          
          for (const line of lines) {
            try {
              const entry = JSON.parse(line);
              
              if (entry.type === 'session') {
                sessionInfo = { ...sessionInfo, ...entry };
              } else if (entry.type === 'message' && entry.message) {
                const msg = entry.message;
                let textContent = '';
                if (Array.isArray(msg.content)) {
                  for (const item of msg.content) {
                    if (item.type === 'text' && item.text) {
                      textContent += item.text + ' ';
                    }
                  }
                } else if (typeof msg.content === 'string') {
                  textContent = msg.content;
                }
                
                if (textContent && !textContent.startsWith('{"type":"toolCall"') && 
                    !textContent.startsWith('{"type":"toolResult"') &&
                    msg.role !== 'system') {
                  allMessages.push({
                    role: msg.role,
                    content: textContent.trim(),
                    timestamp: entry.timestamp || sessionInfo.timestamp,
                    agent: agent === 'main' ? 'Rawy' : agent
                  });
                }
              }
            } catch (e) {
              // Skip malformed lines
            }
          }
          
          const userMessages = allMessages.filter(m => m.role === 'user');
          const assistantMessages = allMessages.filter(m => m.role === 'assistant');
          
          const filteredMessages = [];
          
          if (userMessages.length > 0) {
            filteredMessages.push(userMessages[0]);
          }
          
          if (assistantMessages.length > 0) {
            filteredMessages.push(assistantMessages[assistantMessages.length - 1]);
          }
          
          if (filteredMessages.length > 0) {
            sessions.push({
              sessionId,
              agent: agent === 'main' ? 'Rawy' : agent,
              timestamp: sessionInfo.timestamp,
              messages: filteredMessages
            });
          }
        } catch (e) {
          // Skip problematic files
        }
      }
    }
    
    sessions.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    res.json(sessions.slice(0, 20));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load team chat', details: err.message });
  }
});

// API: Get recent activity for dashboard
app.get('/api/activity', (req, res) => {
  try {
    const activities = [];
    
    // Read from agent session files
    const agentSessions = {
      dev: '/Users/rawy/.openclaw/agents/dev/sessions',
      scout: '/Users/rawy/.openclaw/agents/scout/sessions',
      content: '/Users/rawy/.openclaw/agents/content/sessions',
      ops: '/Users/rawy/.openclaw/agents/ops/sessions'
    };
    
    for (const [agent, sessionsPath] of Object.entries(agentSessions)) {
      try {
        if (!fs.existsSync(sessionsPath)) continue;
        
        const files = fs.readdirSync(sessionsPath)
          .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'))
          .map(f => ({
            file: f,
            path: path.join(sessionsPath, f),
            stats: fs.statSync(path.join(sessionsPath, f))
          }))
          .sort((a, b) => b.stats.mtimeMs - a.stats.mtimeMs)
          .slice(0, 5);
        
        for (const { file, path: filePath, stats } of files) {
          try {
            const content = fs.readFileSync(filePath, 'utf8');
            const lines = content.split('\n').filter(l => l.trim());
            
            // Find the LAST assistant message for the result
            let assistantText = null;
            let timestamp = stats.mtime.toISOString();
            
            // Process lines in reverse to find the last assistant message first
            for (let i = lines.length - 1; i >= 0; i--) {
              try {
                const entry = JSON.parse(lines[i]);
                if (entry.type === 'message' && entry.message?.role === 'assistant') {
                  // Extract text from content
                  let text = '';
                  if (Array.isArray(entry.message.content)) {
                    // content is array of objects like [{type: 'text', text: '...'}]
                    text = entry.message.content.map(c => c.text || '').join(' ');
                  } else if (typeof entry.message.content === 'string') {
                    text = entry.message.content;
                  }
                  
                  if (text.trim()) {
                    assistantText = text.trim();
                    if (entry.timestamp) timestamp = entry.timestamp;
                    break; // Found the last assistant message
                  }
                }
              } catch (e) {
                // Skip malformed lines
              }
            }
            
            // Format description from assistant message (first 80 chars)
            let description;
            if (assistantText) {
              const summary = assistantText.substring(0, 80);
              description = `${summary}${assistantText.length > 80 ? '...' : ''}`;
            } else {
              description = 'Session completed';
            }
            
            activities.push({
              agent,
              timestamp,
              description,
              sessionId: file.replace('.jsonl', '')
            });
          } catch (e) {}
        }
      } catch (e) {}
    }
    
    // Sort by timestamp desc and take last 10
    activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    res.json(activities.slice(0, 10));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load activity', details: err.message });
  }
});

// API: Get next scheduled job time
app.get('/api/cron/next', (req, res) => {
  try {
    // Read OpenClaw config to get cron jobs
    const configPath = '/Users/rawy/.openclaw/config/openclaw.json';
    let nextJobTime = null;
    let nextJobName = null;
    
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const now = Date.now();
      let closestTime = Infinity;
      
      if (config.jobs) {
        for (const job of config.jobs) {
          if (!job.enabled) continue;
          
          let nextRunMs = null;
          
          if (job.kind === 'every' && job.everyMs) {
            // Interval-based job
            const anchorMs = job.anchorMs || 0;
            const elapsed = now - anchorMs;
            const cycles = Math.floor(elapsed / job.everyMs);
            nextRunMs = anchorMs + ((cycles + 1) * job.everyMs);
          } else if (job.kind === 'cron' && job.cron) {
            // For cron, we'll estimate based on common patterns
            // This is a simplified version - full cron parsing is complex
            nextRunMs = null; // Will fall back to default
          }
          
          if (nextRunMs && nextRunMs < closestTime && nextRunMs > now) {
            closestTime = nextRunMs;
            nextJobName = job.name || job.id || 'Scheduled Job';
            nextJobTime = nextRunMs;
          }
        }
      }
    }
    
    // Format the time nicely
    let formattedTime = 'Tonight 23:00';
    let isSoon = false;
    
    if (nextJobTime) {
      const date = new Date(nextJobTime);
      const now = new Date();
      const diffHours = (nextJobTime - now.getTime()) / (1000 * 60 * 60);
      
      if (date.toDateString() === now.toDateString()) {
        // Today
        formattedTime = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
        isSoon = diffHours < 2;
      } else if (diffHours < 24) {
        // Within 24 hours
        formattedTime = `Tomorrow ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
      } else {
        formattedTime = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
      }
    }
    
    res.json({ 
      nextJobTime: nextJobTime ? new Date(nextJobTime).toISOString() : null,
      formattedTime,
      isSoon,
      jobName: nextJobName
    });
  } catch (err) {
    // Fallback to default
    res.json({ formattedTime: 'Tonight 23:00', isSoon: false, jobName: null });
  }
});

// API: Get all meetings (list)
app.get('/api/meetings', (req, res) => {
  try {
    if (!fs.existsSync(MEETINGS_DIR)) {
      return res.json({ meetings: [] });
    }

    const files = fs.readdirSync(MEETINGS_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        const filePath = path.join(MEETINGS_DIR, f);
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const meeting = JSON.parse(content);
          return {
            date: meeting.date,
            type: meeting.type,
            topic: meeting.topic,
            participants: meeting.participants || [],
            turnCount: meeting.turns ? meeting.turns.length : 0,
            actionItemCount: meeting.actionItems ? meeting.actionItems.length : 0,
            insightCount: meeting.insights ? meeting.insights.length : 0
          };
        } catch (e) {
          return null;
        }
      })
      .filter(m => m !== null)
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json({ meetings: files });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load meetings', details: err.message });
  }
});

// API: Get specific meeting by date
app.get('/api/meetings/:date', (req, res) => {
  try {
    const date = req.params.date;
    // Sanitize date to prevent directory traversal
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
    }

    const filePath = path.join(MEETINGS_DIR, `standup-${date}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Meeting not found' });
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const meeting = JSON.parse(content);
    res.json(meeting);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load meeting', details: err.message });
  }
});

// ===========================================
// COLLABORATION API ENDPOINTS
// ===========================================

// API: Get active collaborations for agent status (used by Virtual Office)
// NOTE: This must come BEFORE /api/collabs/:id to avoid being matched as an ID
app.get('/api/collabs/active', (req, res) => {
  try {
    if (!fs.existsSync(COLLABS_DIR)) {
      return res.json({ active: [] });
    }

    const files = fs.readdirSync(COLLABS_DIR)
      .filter(f => f.endsWith('.json') && f.startsWith('collab-'));

    const activeCollabs = [];

    for (const file of files) {
      const filePath = path.join(COLLABS_DIR, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const collab = JSON.parse(content);
        
        // Only include open or escalated collaborations
        if (collab.status === 'open' || collab.status === 'escalated') {
          activeCollabs.push({
            id: collab.id,
            initiator: collab.initiator,
            tagged: collab.tagged,
            status: collab.status,
            currentRound: collab.currentRound || 1,
            lastActivity: collab.exchanges.length > 0 
              ? collab.exchanges[collab.exchanges.length - 1].timestamp 
              : collab.created
          });
        }
      } catch (e) {
        // Skip problematic files
      }
    }

    res.json({ active: activeCollabs });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load active collaborations', details: err.message });
  }
});

// API: Get all collaboration threads
app.get('/api/collabs', (req, res) => {
  try {
    if (!fs.existsSync(COLLABS_DIR)) {
      return res.json({ collabs: [] });
    }

    const { status, agent } = req.query;
    
    const files = fs.readdirSync(COLLABS_DIR)
      .filter(f => f.endsWith('.json') && f.startsWith('collab-'))
      .map(f => {
        const filePath = path.join(COLLABS_DIR, f);
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const collab = JSON.parse(content);
          return {
            id: collab.id,
            created: collab.created,
            initiator: collab.initiator,
            tagged: collab.tagged,
            topic: collab.topic,
            status: collab.status,
            exchangesCount: collab.exchanges ? collab.exchanges.length : 0,
            currentRound: collab.currentRound || 1,
            resolution: collab.resolution
          };
        } catch (e) {
          return null;
        }
      })
      .filter(c => c !== null);

    // Filter by status if provided
    let filtered = files;
    if (status) {
      filtered = filtered.filter(c => c.status === status);
    }
    
    // Filter by agent if provided (either initiator or tagged)
    if (agent) {
      filtered = filtered.filter(c => 
        c.initiator === agent || c.tagged === agent
      );
    }

    // Sort by created date, newest first
    filtered.sort((a, b) => new Date(b.created) - new Date(a.created));

    res.json({ collabs: filtered });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collaborations', details: err.message });
  }
});

// API: Get single collaboration thread
app.get('/api/collabs/:id', (req, res) => {
  try {
    const collabId = req.params.id;
    // Sanitize ID to prevent directory traversal
    if (!/^collab-[\w-]+$/.test(collabId)) {
      return res.status(400).json({ error: 'Invalid collaboration ID format.' });
    }

    const filePath = path.join(COLLABS_DIR, `${collabId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Collaboration not found' });
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const collab = JSON.parse(content);
    res.json(collab);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collaboration', details: err.message });
  }
});

// API: Create new collaboration thread
app.post('/api/collabs', (req, res) => {
  try {
    const { initiator, tagged, topic, message } = req.body;
    
    if (!initiator || !tagged || !topic) {
      return res.status(400).json({ 
        error: 'Missing required fields: initiator, tagged, topic' 
      });
    }

    const timestamp = Date.now();
    const collabId = `collab-${timestamp}-${initiator}`;
    const now = new Date().toISOString();

    const newCollab = {
      id: collabId,
      created: now,
      initiator,
      tagged,
      topic,
      status: 'open',
      currentRound: 1,
      maxRounds: 2,
      exchanges: [],
      resolution: null
    };

    // Add initial message if provided
    if (message) {
      newCollab.exchanges.push({
        from: initiator,
        to: tagged,
        message,
        timestamp: now,
        round: 1
      });
    }

    // Ensure collabs directory exists
    if (!fs.existsSync(COLLABS_DIR)) {
      fs.mkdirSync(COLLABS_DIR, { recursive: true });
    }

    const filePath = path.join(COLLABS_DIR, `${collabId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(newCollab, null, 2));

    res.status(201).json({ success: true, collab: newCollab });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create collaboration', details: err.message });
  }
});

// API: Add exchange to collaboration or update status
app.put('/api/collabs/:id', (req, res) => {
  try {
    const collabId = req.params.id;
    
    // Sanitize ID
    if (!/^collab-[\w-]+$/.test(collabId)) {
      return res.status(400).json({ error: 'Invalid collaboration ID format.' });
    }

    const filePath = path.join(COLLABS_DIR, `${collabId}.json`);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Collaboration not found' });
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const collab = JSON.parse(content);

    const { message, from, to, status, resolution } = req.body;

    // Update status if provided
    if (status) {
      collab.status = status;
    }

    // Update resolution if provided
    if (resolution) {
      collab.resolution = resolution;
    }

    // Add new exchange if provided
    if (message && from && to) {
      const now = new Date().toISOString();
      
      // Determine round: increment when initiator sends a message after tagged replied
      let round = collab.currentRound || 1;
      const lastExchange = collab.exchanges[collab.exchanges.length - 1];
      
      if (lastExchange && lastExchange.to === from && from === collab.initiator) {
        // Initiator responding after being tagged - new round
        round++;
        collab.currentRound = round;
      } else if (lastExchange && lastExchange.from === collab.initiator && from !== collab.initiator) {
        // Tagged responding to initiator - same round
        round = lastExchange.round;
      } else if (collab.exchanges.length === 0 && from === collab.initiator) {
        // First message from initiator
        round = 1;
      }

      collab.exchanges.push({
        from,
        to,
        message,
        timestamp: now,
        round
      });

      collab.currentRound = round;

      // ESCALATION LOGIC: After 2 rounds with no resolution, auto-escalate
      if (round > collab.maxRounds && collab.status === 'open') {
        collab.status = 'escalated';
        collab.resolution = 'escalated_to_rawy';
      }
    }

    fs.writeFileSync(filePath, JSON.stringify(collab, null, 2));

    res.json({ success: true, collab });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update collaboration', details: err.message });
  }
});

// ===========================================
// UNIFIED TIMELINE API
// ===========================================

// API: Get unified timeline (tasks + collabs + standups)
app.get('/api/timeline', (req, res) => {
  try {
    const { filter = 'all' } = req.query;
    const items = [];
    
    // Load tasks
    if (filter === 'all' || filter === 'tasks') {
      try {
        const tasksPath = path.join(WORKSPACE_ROOT, 'tasks.json');
        if (fs.existsSync(tasksPath)) {
          const tasksData = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));
          for (const task of tasksData.tasks || []) {
            items.push({
              type: 'task',
              id: task.id,
              title: task.title,
              status: task.status,
              assignee: task.assignee,
              description: task.description,
              result: task.result,
              timestamp: task.lastUpdated || task.created || new Date().toISOString(),
              created: task.created
            });
          }
        }
      } catch (e) {
        console.error('Error loading tasks for timeline:', e);
      }
    }
    
    // Load collaborations
    if (filter === 'all' || filter === 'collabs') {
      try {
        if (fs.existsSync(COLLABS_DIR)) {
          const files = fs.readdirSync(COLLABS_DIR)
            .filter(f => f.endsWith('.json') && f.startsWith('collab-'));
          
          for (const file of files) {
            try {
              const content = fs.readFileSync(path.join(COLLABS_DIR, file), 'utf8');
              const collab = JSON.parse(content);
              const lastExchange = collab.exchanges && collab.exchanges.length > 0
                ? collab.exchanges[collab.exchanges.length - 1]
                : null;
              
              items.push({
                type: 'collab',
                id: collab.id,
                topic: collab.topic,
                status: collab.status,
                initiator: collab.initiator,
                tagged: collab.tagged,
                currentRound: collab.currentRound || 1,
                lastMessage: lastExchange ? lastExchange.message : null,
                timestamp: lastExchange ? lastExchange.timestamp : collab.created,
                created: collab.created
              });
            } catch (e) {
              // Skip problematic files
            }
          }
        }
      } catch (e) {
        console.error('Error loading collabs for timeline:', e);
      }
    }
    
    // Load standups (meetings)
    if (filter === 'all' || filter === 'standups') {
      try {
        if (fs.existsSync(MEETINGS_DIR)) {
          const files = fs.readdirSync(MEETINGS_DIR)
            .filter(f => f.endsWith('.json'));
          
          for (const file of files) {
            try {
              const content = fs.readFileSync(path.join(MEETINGS_DIR, file), 'utf8');
              const meeting = JSON.parse(content);
              
              // Get first turn preview
              let firstTurnPreview = null;
              if (meeting.turns && meeting.turns.length > 0) {
                firstTurnPreview = meeting.turns[0].message || null;
              }
              
              items.push({
                type: 'standup',
                date: meeting.date,
                topic: meeting.topic,
                participants: meeting.participants || [],
                turnCount: meeting.turns ? meeting.turns.length : 0,
                actionItemCount: meeting.actionItems ? meeting.actionItems.length : 0,
                firstTurnPreview,
                timestamp: meeting.date
              });
            } catch (e) {
              // Skip problematic files
            }
          }
        }
      } catch (e) {
        console.error('Error loading meetings for timeline:', e);
      }
    }
    
    // Sort by timestamp desc
    items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    // Limit to last 50 items
    res.json({ items: items.slice(0, 50) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load timeline', details: err.message });
  }
});

// Start server only if this file is run directly (not required as a module)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`CEO Dashboard running at http://localhost:${PORT}`);
    console.log(`Dashboard: http://localhost:${PORT}`);
    console.log(`Tasks: http://localhost:${PORT}/api/tasks`);
    console.log(`Agent Activity: http://localhost:${PORT}/api/agent-activity`);
    console.log(`Recent Activity: http://localhost:${PORT}/api/activity`);
    console.log(`Strategy: http://localhost:${PORT}/api/strategy`);
    console.log(`Team Chat: http://localhost:${PORT}/api/team-chat`);
    console.log(`Meetings: http://localhost:${PORT}/api/meetings`);
    console.log(`Collaborations: http://localhost:${PORT}/api/collabs`);
    console.log(`SSE Events: http://localhost:${PORT}/api/events`);
  });
}
