/**
 * Memory Watcher Module
 * 
 * Watches agent memory folders for file changes and emits events via SSE.
 * Uses fs.watch with debouncing to avoid spam on rapid writes.
 */

const fs = require('fs');
const path = require('path');

// Track active watchers
const activeWatchers = new Map();

// Debounce timers storage
const debounceTimers = new Map();

// Default debounce interval in ms
const DEBOUNCE_INTERVAL = 100;

/**
 * Initialize file watchers for all agent memory folders
 * @param {Object} agentWorkspaces - Map of agent names to workspace paths
 * @param {Function} broadcastFn - Function to broadcast events (from SSE module)
 * @returns {Object} Object containing initialized watchers and control functions
 */
function initializeWatchers(agentWorkspaces, broadcastFn) {
  if (!broadcastFn || typeof broadcastFn !== 'function') {
    throw new Error('broadcastFn is required and must be a function');
  }

  const watchers = {};

  for (const [agent, workspacePath] of Object.entries(agentWorkspaces)) {
    const memoryPath = path.join(workspacePath, 'memory');
    
    // Skip if memory directory doesn't exist
    if (!fs.existsSync(memoryPath)) {
      console.log(`[MemoryWatcher] Skipping ${agent}: memory directory not found at ${memoryPath}`);
      continue;
    }

    try {
      const watcher = watchMemoryDirectory(agent, memoryPath, broadcastFn);
      if (watcher) {
        watchers[agent] = watcher;
        activeWatchers.set(agent, watcher);
        console.log(`[MemoryWatcher] Watching ${agent} memory at ${memoryPath}`);
      }
    } catch (err) {
      console.error(`[MemoryWatcher] Failed to watch ${agent}: ${err.message}`);
      // Continue with other agents - don't let one failure stop everything
    }
  }

  return {
    watchers,
    closeAll: () => closeAllWatchers(),
    getActiveWatchers: () => Array.from(activeWatchers.keys())
  };
}

/**
 * Watch a specific memory directory for changes
 * @param {string} agent - Agent name
 * @param {string} memoryPath - Path to memory directory
 * @param {Function} broadcastFn - Function to broadcast events
 * @returns {fs.FSWatcher|null} The watcher instance or null on error
 */
function watchMemoryDirectory(agent, memoryPath, broadcastFn) {
  try {
    const watcher = fs.watch(memoryPath, { recursive: false }, (eventType, filename) => {
      // Only watch .md files
      if (!filename || !filename.endsWith('.md')) {
        return;
      }

      // Determine event type
      const filePath = path.join(memoryPath, filename);
      let type = 'modified';
      
      try {
        // Check if file exists - if it's a new file, type is 'created'
        // fs.accessSync throws if file doesn't exist
        fs.accessSync(filePath, fs.constants.F_OK);
        // File exists - could be created or modified
        // We distinguish by checking if we've seen this file before in this session
        const fileKey = `${agent}:${filename}`;
        if (!seenFiles.has(fileKey)) {
          type = 'created';
          seenFiles.add(fileKey);
        }
      } catch (e) {
        // File doesn't exist (deleted) - skip it
        return;
      }

      // Debounce the event
      const debounceKey = `${agent}:${filename}`;
      debounceEvent(debounceKey, () => {
        const payload = {
          type: 'agent_activity',
          agent,
          file: filename,
          ts: new Date().toISOString(),
          activityType: type
        };

        try {
          broadcastFn('agent_activity', payload);
          console.log(`[MemoryWatcher] Event: agent_activity - ${agent}/${filename}`);
        } catch (err) {
          console.error(`[MemoryWatcher] Failed to broadcast event: ${err.message}`);
        }
      });
    });

    // Handle watcher errors
    watcher.on('error', (err) => {
      console.error(`[MemoryWatcher] Error watching ${agent}: ${err.message}`);
    });

    return watcher;
  } catch (err) {
    console.error(`[MemoryWatcher] Failed to create watcher for ${agent}: ${err.message}`);
    return null;
  }
}

// Track files we've seen to distinguish created vs modified
const seenFiles = new Set();

/**
 * Debounce a function call
 * @param {string} key - Unique key for this debounce
 * @param {Function} fn - Function to call after debounce interval
 * @param {number} interval - Debounce interval in ms (default: 100ms)
 */
function debounceEvent(key, fn, interval = DEBOUNCE_INTERVAL) {
  // Clear existing timer if any
  if (debounceTimers.has(key)) {
    clearTimeout(debounceTimers.get(key));
  }

  // Set new timer
  const timer = setTimeout(() => {
    debounceTimers.delete(key);
    fn();
  }, interval);

  debounceTimers.set(key, timer);
}

/**
 * Close all active watchers
 */
function closeAllWatchers() {
  // Clear all debounce timers
  for (const [key, timer] of debounceTimers) {
    clearTimeout(timer);
  }
  debounceTimers.clear();

  // Close all watchers
  for (const [agent, watcher] of activeWatchers) {
    try {
      watcher.close();
      console.log(`[MemoryWatcher] Closed watcher for ${agent}`);
    } catch (err) {
      console.error(`[MemoryWatcher] Error closing watcher for ${agent}: ${err.message}`);
    }
  }
  activeWatchers.clear();
  seenFiles.clear();
}

/**
 * Check if a memory path is currently being watched
 * @param {string} agent - Agent name
 * @returns {boolean}
 */
function isWatching(agent) {
  return activeWatchers.has(agent);
}

/**
 * Get the count of active watchers
 * @returns {number}
 */
function getWatcherCount() {
  return activeWatchers.size;
}

/**
 * Clear the seen files set (useful for testing)
 */
function clearSeenFiles() {
  seenFiles.clear();
}

module.exports = {
  initializeWatchers,
  watchMemoryDirectory,
  closeAllWatchers,
  isWatching,
  getWatcherCount,
  clearSeenFiles,
  DEBOUNCE_INTERVAL
};
