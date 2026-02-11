/**
 * Tasks Watcher Tests
 * 
 * Tests for tasks.json file watching including:
 * - Initialize watcher with fs.watchFile
 * - Detect task creation events
 * - Detect task update events
 * - Broadcast 'task:updated' SSE events
 * - Handle file read errors gracefully
 * - Proper cleanup with closeTasksWatcher()
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const {
  initializeTasksWatcher,
  closeTasksWatcher,
  isTasksWatcherActive,
  getTrackedTaskCount,
  clearPreviousTasks
} = require('./tasksWatcher');

describe('Tasks Watcher', () => {
  let tempDir;
  let tasksPath;
  let broadcastEvents = [];

  // Mock broadcast function
  const mockBroadcast = (eventType, data) => {
    broadcastEvents.push({ eventType, data, receivedAt: Date.now() });
  };

  before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-watcher-test-'));
    tasksPath = path.join(tempDir, 'tasks.json');
    broadcastEvents = [];
    clearPreviousTasks();
  });

  after(() => {
    closeTasksWatcher();
    // Clean up temp directory
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (e) {
      // Ignore cleanup errors
    }
  });

  describe('initializeTasksWatcher()', () => {
    it('should throw error if broadcast function is not provided', () => {
      assert.throws(() => {
        initializeTasksWatcher(tasksPath, null);
      }, /broadcast function is required/);
    });

    it('should throw error if broadcast is not a function', () => {
      assert.throws(() => {
        initializeTasksWatcher(tasksPath, 'not a function');
      }, /broadcast function is required/);
    });

    it('should throw error if tasksPath is not provided', () => {
      assert.throws(() => {
        initializeTasksWatcher(null, mockBroadcast);
      }, /tasksPath is required/);
    });

    it('should initialize watcher and return control object', () => {
      // Create initial tasks.json
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      const result = initializeTasksWatcher(tasksPath, mockBroadcast);

      assert.ok(result, 'should return a result object');
      assert.ok(typeof result.close === 'function', 'should have close function');
      assert.ok(typeof result.isWatching === 'function', 'should have isWatching function');
      assert.strictEqual(isTasksWatcherActive(), true, 'watcher should be active');

      result.close();
    });

    it('should load initial tasks on initialization', () => {
      // Create tasks.json with initial tasks
      const initialTasks = {
        tasks: [
          { id: 'TASK-001', status: 'queued', assignee: 'dev', title: 'Test task 1' },
          { id: 'TASK-002', status: 'done', assignee: 'scout', title: 'Test task 2' }
        ]
      };
      fs.writeFileSync(tasksPath, JSON.stringify(initialTasks, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);

      assert.strictEqual(getTrackedTaskCount(), 2, 'should track 2 initial tasks');

      result.close();
    });

    it('should handle missing tasks.json gracefully', () => {
      const nonExistentPath = path.join(tempDir, 'non-existent-tasks.json');

      // Should not throw
      const result = initializeTasksWatcher(nonExistentPath, mockBroadcast);

      assert.ok(result, 'should return a result object even if file missing');

      result.close();
    });
  });

  describe('Task creation detection', () => {
    it('should broadcast task:created event when new task is added', async () => {
      // Start with empty tasks
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      // Wait for watcher to initialize
      await new Promise(resolve => setTimeout(resolve, 100));

      // Add a new task
      const updatedTasks = {
        tasks: [
          { id: 'TASK-003', status: 'queued', assignee: 'dev', title: 'New task' }
        ]
      };
      fs.writeFileSync(tasksPath, JSON.stringify(updatedTasks, null, 2));

      // Wait for fs.watchFile to detect change (polling interval is 500ms)
      await new Promise(resolve => setTimeout(resolve, 700));

      const createdEvents = broadcastEvents.filter(e => e.eventType === 'task:created');
      assert.ok(createdEvents.length >= 1, 'should have task:created event');

      const event = createdEvents[0];
      assert.strictEqual(event.data.taskId, 'TASK-003', 'event should have correct taskId');
      assert.strictEqual(event.data.status, 'queued', 'event should have correct status');
      assert.strictEqual(event.data.assignee, 'dev', 'event should have correct assignee');
      assert.ok(event.data.timestamp, 'event should have timestamp');

      result.close();
    });
  });

  describe('Task update detection', () => {
    it('should broadcast task:updated event when task status changes', async () => {
      // Start with one task
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-004', status: 'queued', assignee: 'dev', title: 'Task to update' }
        ]
      }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      // Wait for watcher to initialize
      await new Promise(resolve => setTimeout(resolve, 100));

      // Update the task status
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-004', status: 'in-progress', assignee: 'dev', title: 'Task to update' }
        ]
      }, null, 2));

      // Wait for fs.watchFile to detect change
      await new Promise(resolve => setTimeout(resolve, 700));

      const updatedEvents = broadcastEvents.filter(e => e.eventType === 'task:updated');
      assert.ok(updatedEvents.length >= 1, 'should have task:updated event');

      const event = updatedEvents[0];
      assert.strictEqual(event.data.taskId, 'TASK-004', 'event should have correct taskId');
      assert.strictEqual(event.data.status, 'in-progress', 'event should have updated status');
      assert.strictEqual(event.data.assignee, 'dev', 'event should have correct assignee');
      assert.ok(event.data.timestamp, 'event should have timestamp');

      result.close();
    });

    it('should broadcast task:updated event when task assignee changes', async () => {
      // Start with one task
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-005', status: 'queued', assignee: 'dev', title: 'Task to reassign' }
        ]
      }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      // Wait for watcher to initialize
      await new Promise(resolve => setTimeout(resolve, 100));

      // Change the assignee
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-005', status: 'queued', assignee: 'scout', title: 'Task to reassign' }
        ]
      }, null, 2));

      // Wait for fs.watchFile to detect change
      await new Promise(resolve => setTimeout(resolve, 700));

      const updatedEvents = broadcastEvents.filter(e => e.eventType === 'task:updated');
      assert.ok(updatedEvents.length >= 1, 'should have task:updated event for assignee change');

      const event = updatedEvents[0];
      assert.strictEqual(event.data.taskId, 'TASK-005', 'event should have correct taskId');
      assert.strictEqual(event.data.assignee, 'scout', 'event should have updated assignee');

      result.close();
    });

    it('should not broadcast event when task has no changes', async () => {
      // Start with one task
      const initialData = {
        tasks: [
          { id: 'TASK-006', status: 'queued', assignee: 'dev', title: 'Unchanged task' }
        ]
      };
      fs.writeFileSync(tasksPath, JSON.stringify(initialData, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      // Wait for watcher to initialize
      await new Promise(resolve => setTimeout(resolve, 100));

      // Write the exact same data (simulating a no-op update)
      fs.writeFileSync(tasksPath, JSON.stringify(initialData, null, 2));

      // Wait for fs.watchFile to detect change
      await new Promise(resolve => setTimeout(resolve, 700));

      const taskEvents = broadcastEvents.filter(e =>
        e.eventType === 'task:created' || e.eventType === 'task:updated'
      );
      assert.strictEqual(taskEvents.length, 0, 'should not broadcast event for unchanged task');

      result.close();
    });
  });

  describe('Event payload structure', () => {
    it('should include all required fields in task:updated payload', async () => {
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-007', status: 'queued', assignee: 'dev', title: 'Payload test' }
        ]
      }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      await new Promise(resolve => setTimeout(resolve, 100));

      // Update task
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-007', status: 'done', assignee: 'dev', title: 'Payload test' }
        ]
      }, null, 2));

      await new Promise(resolve => setTimeout(resolve, 700));

      const updatedEvents = broadcastEvents.filter(e => e.eventType === 'task:updated');
      assert.ok(updatedEvents.length >= 1, 'should have task:updated event');

      const payload = updatedEvents[0].data;
      assert.ok(payload.taskId, 'payload should have taskId');
      assert.ok(payload.status, 'payload should have status');
      assert.ok(payload.assignee, 'payload should have assignee');
      assert.ok(payload.timestamp, 'payload should have timestamp');
      assert.ok(typeof payload.timestamp === 'string', 'timestamp should be string');

      result.close();
    });
  });

  describe('Error handling', () => {
    it('should handle JSON parse errors gracefully', async () => {
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      await new Promise(resolve => setTimeout(resolve, 100));

      // Write invalid JSON
      fs.writeFileSync(tasksPath, 'invalid json {{{');

      // Wait for fs.watchFile to detect change
      await new Promise(resolve => setTimeout(resolve, 700));

      // Should not have crashed - watcher should still be active
      assert.strictEqual(isTasksWatcherActive(), true, 'watcher should still be active after parse error');

      result.close();
    });

    it('should handle missing tasks array gracefully', async () => {
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      broadcastEvents = [];

      await new Promise(resolve => setTimeout(resolve, 100));

      // Write JSON without tasks array
      fs.writeFileSync(tasksPath, JSON.stringify({ otherField: 'value' }, null, 2));

      // Wait for fs.watchFile to detect change
      await new Promise(resolve => setTimeout(resolve, 700));

      // Should not have crashed
      assert.strictEqual(isTasksWatcherActive(), true, 'watcher should still be active');

      result.close();
    });
  });

  describe('closeTasksWatcher()', () => {
    it('should stop watching tasks.json', () => {
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      assert.strictEqual(isTasksWatcherActive(), true, 'watcher should be active');

      result.close();

      assert.strictEqual(isTasksWatcherActive(), false, 'watcher should not be active after close');
    });

    it('should clear tracked tasks on close', () => {
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-008', status: 'queued', assignee: 'dev', title: 'Task' }
        ]
      }, null, 2));

      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      assert.strictEqual(getTrackedTaskCount(), 1, 'should have tracked tasks');

      result.close();

      assert.strictEqual(getTrackedTaskCount(), 0, 'should have no tracked tasks after close');
    });

    it('should be safe to call close multiple times', () => {
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      const result = initializeTasksWatcher(tasksPath, mockBroadcast);

      assert.doesNotThrow(() => {
        result.close();
        result.close();
        result.close();
      });
    });
  });

  describe('Utility functions', () => {
    it('isTasksWatcherActive() should return correct status', () => {
      fs.writeFileSync(tasksPath, JSON.stringify({ tasks: [] }, null, 2));

      assert.strictEqual(isTasksWatcherActive(), false, 'should be inactive before init');

      const result = initializeTasksWatcher(tasksPath, mockBroadcast);
      assert.strictEqual(isTasksWatcherActive(), true, 'should be active after init');

      result.close();
      assert.strictEqual(isTasksWatcherActive(), false, 'should be inactive after close');
    });

    it('getTrackedTaskCount() should return correct count', () => {
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-009', status: 'queued', assignee: 'dev', title: 'Task 1' },
          { id: 'TASK-010', status: 'done', assignee: 'scout', title: 'Task 2' },
          { id: 'TASK-011', status: 'queued', assignee: 'ops', title: 'Task 3' }
        ]
      }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);

      assert.strictEqual(getTrackedTaskCount(), 3, 'should track 3 tasks');

      result.close();
    });

    it('clearPreviousTasks() should reset tracked tasks', () => {
      fs.writeFileSync(tasksPath, JSON.stringify({
        tasks: [
          { id: 'TASK-012', status: 'queued', assignee: 'dev', title: 'Task' }
        ]
      }, null, 2));

      clearPreviousTasks();
      const result = initializeTasksWatcher(tasksPath, mockBroadcast);

      assert.strictEqual(getTrackedTaskCount(), 1, 'should have 1 tracked task');

      clearPreviousTasks();

      assert.strictEqual(getTrackedTaskCount(), 0, 'should have 0 tracked tasks after clear');

      result.close();
    });
  });
});
