const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const app = express();
const PORT = 3847;

const WORKSPACE_ROOT = '/Users/rawy/.openclaw/workspace';
const AGENT_WORKSPACES = {
  dev: '/Users/rawy/.openclaw/workspace-dev',
  scout: '/Users/rawy/.openclaw/workspace-scout',
  content: '/Users/rawy/.openclaw/workspace-content'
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

app.listen(PORT, () => {
  console.log(`CEO Dashboard running at http://localhost:${PORT}`);
  console.log(`Tasks: http://localhost:${PORT}/api/tasks`);
  console.log(`Agent Activity: http://localhost:${PORT}/api/agent-activity`);
  console.log(`Strategy: http://localhost:${PORT}/api/strategy`);
});
