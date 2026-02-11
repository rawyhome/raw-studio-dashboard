/**
 * Meetings Watcher Module
 * 
 * Watches the meetings directory for standup JSON file changes and emits SSE events.
 */

const fs = require('fs');
const path = require('path');

// Track active watcher
let meetingsWatcher = null;
let broadcastFn = null;
let meetingsPath = null;

// Debounce timers storage
const debounceTimers = new Map();
const DEBOUNCE_INTERVAL = 100;

/**
 * Initialize the meetings directory watcher
 * @param {string} meetingsDirPath - Path to meetings directory
 * @param {Function} broadcast - Function to broadcast SSE events
 * @returns {Object} Object with watcher control functions
 */
function initializeMeetingsWatcher(meetingsDirPath, broadcast) {
  if (!broadcast || typeof broadcast !== 'function') {
    throw new Error('broadcast function is required and must be a function');
  }

  if (!meetingsDirPath || typeof meetingsDirPath !== 'string') {
    throw new Error('meetingsDirPath is required and must be a string');
  }

  meetingsPath = meetingsDirPath;
  broadcastFn = broadcast;

  // Create directory if it doesn't exist
  if (!fs.existsSync(meetingsPath)) {
    try {
      fs.mkdirSync(meetingsPath, { recursive: true });
      console.log(`[MeetingsWatcher] Created meetings directory at ${meetingsPath}`);
    } catch (err) {
      console.error(`[MeetingsWatcher] Failed to create meetings directory: ${err.message}`);
    }
  }

  // Set up fs.watch for the directory
  try {
    meetingsWatcher = fs.watch(meetingsPath, { recursive: false }, (eventType, filename) => {
      // Only watch standup JSON files
      if (!filename || !filename.endsWith('.json') || !filename.startsWith('standup-')) {
        return;
      }

      const filePath = path.join(meetingsPath, filename);
      
      // Check if file still exists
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
        handleMeetingChange(filename, eventType);
      });
    });

    meetingsWatcher.on('error', (err) => {
      console.error(`[MeetingsWatcher] Watcher error: ${err.message}`);
    });

    console.log(`[MeetingsWatcher] Watching meetings directory at ${meetingsPath}`);
  } catch (err) {
    console.error(`[MeetingsWatcher] Failed to create watcher: ${err.message}`);
  }

  return {
    close: () => closeMeetingsWatcher(),
    isWatching: () => meetingsWatcher !== null
  };
}

/**
 * Handle a meeting file change
 * @param {string} filename - Name of the meeting file
 * @param {string} eventType - fs.watch event type
 */
function handleMeetingChange(filename, eventType) {
  try {
    const filePath = path.join(meetingsPath, filename);
    
    // Try to read and parse the meeting file
    let meetingData = null;
    
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      meetingData = JSON.parse(content);
    } catch (e) {
      console.log(`[MeetingsWatcher] Could not read ${filename}, skipping event`);
      return;
    }

    // Extract date from filename (standup-YYYY-MM-DD.json)
    const dateMatch = filename.match(/standup-(\d{4}-\d{2}-\d{2})\.json/);
    const meetingDate = dateMatch ? dateMatch[1] : 'unknown';

    const payload = {
      type: 'meeting',
      agent: meetingData?.participants?.[0] || 'system',
      file: filename,
      ts: new Date().toISOString(),
      meetingDate: meetingDate,
      topic: meetingData?.topic || 'Daily Standup',
      participants: meetingData?.participants || []
    };

    if (broadcastFn) {
      broadcastFn('meeting', payload);
      console.log(`[MeetingsWatcher] Event: ${eventType} - ${filename}`);
    }
  } catch (err) {
    console.error(`[MeetingsWatcher] Error handling meeting change: ${err.message}`);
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
 * Close the meetings watcher and clean up
 */
function closeMeetingsWatcher() {
  // Clear all debounce timers
  for (const [key, timer] of debounceTimers) {
    clearTimeout(timer);
  }
  debounceTimers.clear();

  if (meetingsWatcher) {
    try {
      meetingsWatcher.close();
      console.log('[MeetingsWatcher] Stopped watching meetings directory');
    } catch (err) {
      console.error(`[MeetingsWatcher] Error closing watcher: ${err.message}`);
    }
    meetingsWatcher = null;
  }

  broadcastFn = null;
  meetingsPath = null;
}

/**
 * Check if the meetings watcher is active
 * @returns {boolean}
 */
function isMeetingsWatcherActive() {
  return meetingsWatcher !== null;
}

module.exports = {
  initializeMeetingsWatcher,
  closeMeetingsWatcher,
  isMeetingsWatcherActive
};