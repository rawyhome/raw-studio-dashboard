const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const app = express();
const PORT = 3847;

// Disable caching for all API routes
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

const WORKSPACE_ROOT = '/Users/rawy/.openclaw/workspace';
const AGENT_WORKSPACES = {
  dev: '/Users/rawy/.openclaw/workspace-dev',
  scout: '/Users/rawy/.openclaw/workspace-scout',
  content: '/Users/rawy/.openclaw/workspace-content'
};

// Session paths for Team Chat
const SESSION_PATHS = {
  dev: '/Users/rawy/.openclaw/agents/dev/sessions',
  scout: '/Users/rawy/.openclaw/agents/scout/sessions',
  content: '/Users/rawy/.openclaw/agents/content/sessions',
  main: '/Users/rawy/.openclaw/agents/main/sessions'
};

app.use(express.static('public'));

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
        
        // Extract date from filename (YYYY-MM-DD.md)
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
  
  // Sort by date descending, then by agent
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
// Shows only: First user message (instruction) + Last assistant message (result)
app.get('/api/team-chat', (req, res) => {
  try {
    const sessions = [];
    
    for (const [agent, sessionsPath] of Object.entries(SESSION_PATHS)) {
      if (!fs.existsSync(sessionsPath)) continue;
      
      const files = fs.readdirSync(sessionsPath)
        .filter(f => f.endsWith('.jsonl') && !f.includes('.lock') && !f.includes('.deleted'))
        .map(f => {
          const stat = fs.statSync(path.join(sessionsPath, f));
          return { file: f, mtime: stat.mtime };
        })
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 20); // Last 20 sessions per agent
      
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
                // Extract text content from the content array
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
                
                // Skip if it's just a tool call JSON or system message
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
          
          // Filter to only first user message and last assistant message
          const userMessages = allMessages.filter(m => m.role === 'user');
          const assistantMessages = allMessages.filter(m => m.role === 'assistant');
          
          const filteredMessages = [];
          
          // First user message (the instruction/task)
          if (userMessages.length > 0) {
            filteredMessages.push(userMessages[0]);
          }
          
          // Last assistant message (the final result)
          if (assistantMessages.length > 0) {
            filteredMessages.push(assistantMessages[assistantMessages.length - 1]);
          }
          
          if (filteredMessages.length > 0) {
            sessions.push({
              sessionId,
              agent: agent === 'main' ? 'Rawy' : agent,
              timestamp: sessionInfo.timestamp,
              messages: filteredMessages // Only 2 messages max: first user + last assistant
            });
          }
        } catch (e) {
          // Skip problematic files
        }
      }
    }
    
    // Sort by timestamp descending
    sessions.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    // Limit to 20 most recent sessions total
    res.json(sessions.slice(0, 20));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load team chat', details: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`CEO Dashboard running at http://localhost:${PORT}`);
  console.log(`Tasks: http://localhost:${PORT}/api/tasks`);
  console.log(`Agent Activity: http://localhost:${PORT}/api/agent-activity`);
  console.log(`Strategy: http://localhost:${PORT}/api/strategy`);
  console.log(`Team Chat: http://localhost:${PORT}/api/team-chat`);
});
