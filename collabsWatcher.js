/**
 * Collabs Watcher Module
 * 
 * Watches the collabs directory for JSON file changes and emits SSE events.
 */

const fs = require('fs');
const path = require('path');

// Track active watcher
let collabsWatcher = null;
let broadcastFn = null;
let collabsPath = null;

// Debounce timers storage
const debounceTimers = new Map();
const DEBOUNCE_INTERVAL = 100;

/**
 * Initialize the collabs directory watcher
 * @param {string} collabsDirPath - Path to collabs directory
 * @param {Function} broadcast - Function to broadcast SSE events
 * @returns {Object} Object with watcher control functions
 */
function initializeCollabsWatcher(collabsDirPath, broadcast) {
  if (!broadcast || typeof broadcast !== 'function') {
    throw new Error('broadcast function is required and must be a function');
  }

  if (!collabsDirPath || typeof collabsDirPath !== 'string') {
    throw new Error('collabsDirPath is required and must be a string');
  }

  collabsPath = collabsDirPath;
  broadcastFn = broadcast;

  // Create directory if it doesn't exist
  if (!fs.existsSync(collabsPath)) {
    try {
      fs.mkdirSync(collabsPath, { recursive: true });
      console.log(`[CollabsWatcher] Created collabs directory at ${collabsPath}`);
    } catch (err) {
      console.error(`[CollabsWatcher] Failed to create collabs directory: ${err.message}`);
      // Continue - watcher will just not detect files
    }
  }

  // Set up fs.watch for the directory
  try {
    collabsWatcher = fs.watch(collabsPath, { recursive: false }, (eventType, filename) => {
      // Only watch .json files
      if (!filename || !filename.endsWith('.json') || !filename.startsWith('collab-')) {
        return;
      }

      const filePath = path.join(collabsPath, filename);
      
      // Check if file still exists (it might have been deleted)
      let exists = false;
      try {
        fs.accessSync(filePath, fs.constants.F_OK);
        exists = true;
      } catch (e) {
        exists = false;
      }

      if (!exists) {
        return; // File was deleted, skip
      }

      // Debounce the event
      debounceEvent(filename, () => {
        handleCollabChange(filename, eventType);
      });
    });

    collabsWatcher.on('error', (err) => {
      console.error(`[CollabsWatcher] Watcher error: ${err.message}`);
    });

    console.log(`[CollabsWatcher] Watching collabs directory at ${collabsPath}`);
  } catch (err) {
    console.error(`[CollabsWatcher] Failed to create watcher: ${err.message}`);
  }

  return {
    close: () => closeCollabsWatcher(),
    isWatching: () => collabsWatcher !== null
  };
}

/**
 * Handle a collab file change
 * @param {string} filename - Name of the collab file
 * @param {string} eventType - fs.watch event type ('rename' or 'change')
 */
function handleCollabChange(filename, eventType) {
  try {
    const filePath = path.join(collabsPath, filename);
    
    // Try to read and parse the collab file
    let collabData = null;
    let initiator = 'unknown';
    
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      collabData = JSON.parse(content);
      initiator = collabData.initiator || 'unknown';
    } catch (e) {
      // File might be in the middle of being written
      console.log(`[CollabsWatcher] Could not read ${filename}, skipping event`);
      return;
    }

    const payload = {
      type: 'collab',
      agent: initiator,
      file: filename,
      ts: new Date().toISOString(),
      collabId: collabData?.id || filename.replace('.json', ''),
      status: collabData?.status || 'unknown'
    };

    if (broadcastFn) {
      broadcastFn('collab', payload);
      console.log(`[CollabsWatcher] Event: ${eventType} - ${filename} (${initiator})`);
    }
  } catch (err) {
    console.error(`[CollabsWatcher] Error handling collab change: ${err.message}`);
  }
}

/**
 * Debounce a function call
 * @param {string} key - Unique key for this debounce
 * @param {Function} fn - Function to call after debounce interval
 * @param {number} interval - Debounce interval in ms
 */
function debounceEvent(key, fn, interval = DEBOUNCE_INTERVAL) {
  if (debounceTimers.has(key)) {
    clearTimeout(debounceTimers.get(key));
  }

  const timer = setTimeout(() => {
    debounceTimers.delete(key);
    fn();
  }, interval);

  debounceTimers.set(key, timer);
}

/**
 * Close the collabs watcher and clean up
 */
function closeCollabsWatcher() {
  // Clear all debounce timers
  for (const [key, timer] of debounceTimers) {
    clearTimeout(timer);
  }
  debounceTimers.clear();

  if (collabsWatcher) {
    try {
      collabsWatcher.close();
      console.log('[CollabsWatcher] Stopped watching collabs directory');
    } catch (err) {
      console.error(`[CollabsWatcher] Error closing watcher: ${err.message}`);
    }
    collabsWatcher = null;
  }

  broadcastFn = null;
  collabsPath = null;
}

/**
 * Check if the collabs watcher is active
 * @returns {boolean}
 */
function isCollabsWatcherActive() {
  return collabsWatcher !== null;
}

module.exports = {
  initializeCollabsWatcher,
  closeCollabsWatcher,
  isCollabsWatcherActive
};