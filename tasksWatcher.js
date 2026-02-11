/**
 * Tasks Watcher Module
 * 
 * Watches tasks.json for changes and emits SSE events when tasks are
 * created or updated. Uses fs.watchFile for cross-platform atomic write handling.
 */

const fs = require('fs');
const path = require('path');

// Track the tasks watcher
let tasksWatcher = null;
let broadcastFn = null;

// Store previous tasks state to detect changes
let previousTasks = new Map();

/**
 * Initialize the tasks.json file watcher
 * @param {string} tasksPath - Path to tasks.json file
 * @param {Function} broadcast - Function to broadcast SSE events
 * @returns {Object} Object with watcher control functions
 */
function initializeTasksWatcher(tasksPath, broadcast) {
  if (!broadcast || typeof broadcast !== 'function') {
    throw new Error('broadcast function is required and must be a function');
  }

  if (!tasksPath || typeof tasksPath !== 'string') {
    throw new Error('tasksPath is required and must be a string');
  }

  broadcastFn = broadcast;

  // Load initial state if file exists
  loadInitialTasks(tasksPath);

  // Set up fs.watchFile with persistent polling
  // Using watchFile instead of watch for better cross-platform atomic write handling
  fs.watchFile(tasksPath, { interval: 500 }, (curr, prev) => {
    // Check if file was modified (mtime changed)
    if (curr.mtime !== prev.mtime) {
      handleTasksFileChange(tasksPath);
    }
  });

  tasksWatcher = { tasksPath };

  console.log(`[TasksWatcher] Watching tasks.json at ${tasksPath}`);

  return {
    close: () => closeTasksWatcher(),
    isWatching: () => tasksWatcher !== null
  };
}

/**
 * Load initial tasks state from file
 * @param {string} tasksPath - Path to tasks.json file
 */
function loadInitialTasks(tasksPath) {
  try {
    if (!fs.existsSync(tasksPath)) {
      console.log(`[TasksWatcher] tasks.json not found at ${tasksPath}`);
      return;
    }

    const data = fs.readFileSync(tasksPath, 'utf8');
    const tasksData = JSON.parse(data);

    if (tasksData.tasks && Array.isArray(tasksData.tasks)) {
      for (const task of tasksData.tasks) {
        previousTasks.set(task.id, {
          status: task.status,
          assignee: task.assignee,
          title: task.title
        });
      }
    }

    console.log(`[TasksWatcher] Loaded ${previousTasks.size} tasks initially`);
  } catch (err) {
    console.error(`[TasksWatcher] Error loading initial tasks: ${err.message}`);
    // Don't throw - continue without initial state
  }
}

/**
 * Handle tasks.json file change event
 * @param {string} tasksPath - Path to tasks.json file
 */
function handleTasksFileChange(tasksPath) {
  try {
    const data = fs.readFileSync(tasksPath, 'utf8');
    const tasksData = JSON.parse(data);

    if (!tasksData.tasks || !Array.isArray(tasksData.tasks)) {
      return;
    }

    const currentTasks = new Map();

    for (const task of tasksData.tasks) {
      currentTasks.set(task.id, {
        status: task.status,
        assignee: task.assignee,
        title: task.title
      });

      // Check if this is a new task or an update
      const previousTask = previousTasks.get(task.id);

      if (!previousTask) {
        // New task created
        broadcastTaskEvent('task:created', task);
      } else if (
        previousTask.status !== task.status ||
        previousTask.assignee !== task.assignee
      ) {
        // Task updated
        broadcastTaskEvent('task:updated', task);
      }
    }

    // Update previous state
    previousTasks = currentTasks;
  } catch (err) {
    console.error(`[TasksWatcher] Error handling tasks file change: ${err.message}`);
    // Don't crash - just log the error
  }
}

/**
 * Broadcast a task event via SSE
 * @param {string} eventType - Event type ('task:created' or 'task:updated')
 * @param {Object} task - Task object
 */
function broadcastTaskEvent(eventType, task) {
  if (!broadcastFn) {
    console.error('[TasksWatcher] No broadcast function available');
    return;
  }

  // Map to spec-compliant format: task_update
  const payload = {
    type: 'task_update',
    agent: task.assignee || 'unknown',
    file: `${task.id}.json`,
    ts: new Date().toISOString(),
    taskId: task.id,
    status: task.status
  };

  try {
    broadcastFn('task_update', payload);
    console.log(`[TasksWatcher] Event: ${eventType} - ${task.id}`);
  } catch (err) {
    console.error(`[TasksWatcher] Failed to broadcast event: ${err.message}`);
  }
}

/**
 * Close the tasks watcher and clean up
 */
function closeTasksWatcher() {
  if (tasksWatcher && tasksWatcher.tasksPath) {
    fs.unwatchFile(tasksWatcher.tasksPath);
    console.log(`[TasksWatcher] Stopped watching tasks.json`);
  }

  tasksWatcher = null;
  broadcastFn = null;
  previousTasks.clear();
}

/**
 * Check if the tasks watcher is active
 * @returns {boolean}
 */
function isTasksWatcherActive() {
  return tasksWatcher !== null;
}

/**
 * Get the count of tracked tasks
 * @returns {number}
 */
function getTrackedTaskCount() {
  return previousTasks.size;
}

/**
 * Clear the previous tasks state (useful for testing)
 */
function clearPreviousTasks() {
  previousTasks.clear();
}

module.exports = {
  initializeTasksWatcher,
  closeTasksWatcher,
  isTasksWatcherActive,
  getTrackedTaskCount,
  clearPreviousTasks
};
