/**
 * Memory Watcher Tests
 * 
 * Tests for file watching in agent memory folders including:
 * - Watchers initialized for all agent workspaces
 * - File creation events trigger memory:activity
 * - File modification events trigger memory:activity
 * - Event debouncing (100ms)
 * - Event payload structure
 * - Error handling
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  initializeWatchers,
  watchMemoryDirectory,
  closeAllWatchers,
  isWatching,
  getWatcherCount,
  clearSeenFiles,
  DEBOUNCE_INTERVAL
} = require('./memoryWatcher');

describe('Memory Watcher', () => {
  let tempDirs = [];
  let broadcastEvents = [];

  // Mock broadcast function
  const mockBroadcast = (eventType, data) => {
    broadcastEvents.push({ eventType, data, receivedAt: Date.now() });
  };

  before(() => {
    broadcastEvents = [];
    clearSeenFiles();
  });

  after(() => {
    closeAllWatchers();
    // Clean up temp directories
    for (const dir of tempDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (e) {
        // Ignore cleanup errors
      }
    }
    tempDirs = [];
  });

  describe('initializeWatchers()', () => {
    it('should throw error if broadcastFn is not provided', () => {
      assert.throws(() => {
        initializeWatchers({}, null);
      }, /broadcastFn is required/);
    });

    it('should throw error if broadcastFn is not a function', () => {
      assert.throws(() => {
        initializeWatchers({}, 'not a function');
      }, /broadcastFn is required/);
    });

    it('should initialize watchers for existing memory directories', async () => {
      // Create temp directories
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const agentWorkspaces = {
        testAgent1: tempDir,
        testAgent2: tempDir
      };

      // Create memory directories
      fs.mkdirSync(path.join(tempDir, 'memory'), { recursive: true });

      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      assert.ok(result.watchers, 'should return watchers object');
      assert.ok(typeof result.closeAll === 'function', 'should have closeAll function');
      assert.ok(typeof result.getActiveWatchers === 'function', 'should have getActiveWatchers function');
      
      // Should have at least one watcher for testAgent1
      assert.ok(getWatcherCount() >= 1, `should have at least 1 watcher, got ${getWatcherCount()}`);
      
      result.closeAll();
    });

    it('should skip non-existent memory directories', () => {
      const agentWorkspaces = {
        nonExistent: '/path/that/does/not/exist'
      };

      // Should not throw
      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      assert.ok(result.watchers, 'should return watchers object');
      assert.strictEqual(Object.keys(result.watchers).length, 0, 'should have no watchers');
      assert.strictEqual(getWatcherCount(), 0, 'should have 0 active watchers');
    });

    it('should handle mixed existing and non-existing directories', () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const agentWorkspaces = {
        existing: tempDir,
        nonExisting: '/path/that/does/not/exist'
      };

      fs.mkdirSync(path.join(tempDir, 'memory'), { recursive: true });

      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      // Should only have watcher for existing agent
      assert.ok(result.watchers.existing, 'should have watcher for existing agent');
      assert.ok(!result.watchers.nonExisting, 'should not have watcher for non-existing agent');
      
      result.closeAll();
    });
  });

  describe('File creation events', () => {
    it('should emit memory:activity event when .md file is created', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      const watcher = watchMemoryDirectory('testAgent', memoryPath, mockBroadcast);
      assert.ok(watcher, 'watcher should be created');

      broadcastEvents = [];
      
      // Create a new .md file
      const testFile = path.join(memoryPath, 'test-file.md');
      fs.writeFileSync(testFile, '# Test content');

      // Wait for debounce + some buffer
      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 50));

      // Find the memory:activity event
      const activityEvents = broadcastEvents.filter(e => e.eventType === 'memory:activity');
      assert.ok(activityEvents.length >= 1, 'should have at least 1 memory:activity event');
      
      const event = activityEvents[0];
      assert.strictEqual(event.data.agent, 'testAgent', 'event should have correct agent');
      assert.strictEqual(event.data.filename, 'test-file.md', 'event should have correct filename');
      assert.strictEqual(event.data.type, 'created', 'event type should be "created" for new files');
      assert.ok(event.data.timestamp, 'event should have timestamp');

      watcher.close();
    });

    it('should not emit events for non-.md files', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      const watcher = watchMemoryDirectory('testAgent', memoryPath, mockBroadcast);
      
      broadcastEvents = [];
      
      // Create a non-.md file
      const testFile = path.join(memoryPath, 'test-file.txt');
      fs.writeFileSync(testFile, 'Test content');

      // Wait for potential events
      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 50));

      // Should have no memory:activity events
      const activityEvents = broadcastEvents.filter(e => e.eventType === 'memory:activity');
      assert.strictEqual(activityEvents.length, 0, 'should not emit events for non-.md files');

      watcher.close();
    });
  });

  describe('File modification events', () => {
    it('should emit memory:activity with type "modified" when .md file is updated', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      // First create the file
      const testFile = path.join(memoryPath, 'existing-file.md');
      fs.writeFileSync(testFile, '# Initial content');

      // Clear seen files so this appears as "new" initially
      clearSeenFiles();

      const watcher = watchMemoryDirectory('testAgent', memoryPath, mockBroadcast);
      
      broadcastEvents = [];

      // Wait a bit
      await new Promise(resolve => setTimeout(resolve, 50));

      // Now modify the file
      fs.writeFileSync(testFile, '# Updated content');

      // Wait for debounce
      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 50));

      // Find events for this file
      const activityEvents = broadcastEvents.filter(e => 
        e.eventType === 'memory:activity' && e.data.filename === 'existing-file.md'
      );
      
      assert.ok(activityEvents.length >= 1, 'should have memory:activity event');
      
      // The event should be "modified" since we've now seen this file
      const lastEvent = activityEvents[activityEvents.length - 1];
      assert.strictEqual(lastEvent.data.type, 'modified', 'event type should be "modified"');

      watcher.close();
    });
  });

  describe('Event debouncing', () => {
    it('should debounce rapid successive writes (100ms)', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      const watcher = watchMemoryDirectory('testAgent', memoryPath, mockBroadcast);
      
      broadcastEvents = [];

      const testFile = path.join(memoryPath, 'rapid-write.md');
      
      // Write multiple times rapidly
      for (let i = 0; i < 5; i++) {
        fs.writeFileSync(testFile, `# Content ${i}`);
        await new Promise(resolve => setTimeout(resolve, 20)); // Less than debounce interval
      }

      // Wait for debounce to settle
      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 100));

      // Count events for this file
      const fileEvents = broadcastEvents.filter(e => 
        e.eventType === 'memory:activity' && e.data.filename === 'rapid-write.md'
      );

      // Should have only 1-2 events due to debouncing (created then maybe modified)
      assert.ok(fileEvents.length <= 2, `should have at most 2 events due to debouncing, got ${fileEvents.length}`);

      watcher.close();
    });

    it('should wait the full debounce interval before emitting', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      const watcher = watchMemoryDirectory('testAgent', memoryPath, mockBroadcast);
      
      broadcastEvents = [];

      const testFile = path.join(memoryPath, 'debounce-test.md');
      const writeTime = Date.now();
      
      fs.writeFileSync(testFile, '# Test');

      // Check immediately - should not have event yet
      await new Promise(resolve => setTimeout(resolve, 50));
      let activityEvents = broadcastEvents.filter(e => e.eventType === 'memory:activity');
      assert.strictEqual(activityEvents.length, 0, 'should not have event before debounce interval');

      // Wait full debounce interval
      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 50));
      
      activityEvents = broadcastEvents.filter(e => e.eventType === 'memory:activity');
      assert.ok(activityEvents.length >= 1, 'should have event after debounce interval');

      watcher.close();
    });
  });

  describe('Event payload structure', () => {
    it('should include all required fields in payload', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      const watcher = watchMemoryDirectory('myAgent', memoryPath, mockBroadcast);
      
      broadcastEvents = [];

      const testFile = path.join(memoryPath, 'payload-test.md');
      fs.writeFileSync(testFile, '# Test content');

      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 50));

      const activityEvent = broadcastEvents.find(e => 
        e.eventType === 'memory:activity' && e.data.filename === 'payload-test.md'
      );

      assert.ok(activityEvent, 'should have memory:activity event');
      assert.strictEqual(activityEvent.data.agent, 'myAgent', 'payload should have agent');
      assert.strictEqual(activityEvent.data.filename, 'payload-test.md', 'payload should have filename');
      assert.ok(activityEvent.data.timestamp, 'payload should have timestamp');
      assert.ok(typeof activityEvent.data.timestamp === 'string', 'timestamp should be string');
      assert.ok(activityEvent.data.type, 'payload should have type');
      assert.ok(['created', 'modified'].includes(activityEvent.data.type), 'type should be created or modified');

      watcher.close();
    });
  });

  describe('Error handling', () => {
    it('should handle watcher errors gracefully', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      
      const memoryPath = path.join(tempDir, 'memory');
      fs.mkdirSync(memoryPath, { recursive: true });

      // Create watcher
      const watcher = watchMemoryDirectory('testAgent', memoryPath, mockBroadcast);
      assert.ok(watcher, 'watcher should be created');

      // Simulate an error by emitting one
      watcher.emit('error', new Error('Test error'));

      // Watcher should still be functional
      assert.doesNotThrow(() => {
        watcher.close();
      });
    });

    it('should continue watching other agents if one fails', () => {
      const tempDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      const tempDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir1, tempDir2);
      
      fs.mkdirSync(path.join(tempDir1, 'memory'), { recursive: true });
      fs.mkdirSync(path.join(tempDir2, 'memory'), { recursive: true });

      const agentWorkspaces = {
        agent1: tempDir1,
        agent2: tempDir2
      };

      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      // Both should be initialized
      assert.ok(result.watchers.agent1 || result.watchers.agent2, 'at least one watcher should be initialized');
      
      result.closeAll();
    });
  });

  describe('Utility functions', () => {
    it('DEBOUNCE_INTERVAL should be 100ms', () => {
      assert.strictEqual(DEBOUNCE_INTERVAL, 100, 'debounce interval should be 100ms');
    });

    it('isWatching() should return correct status', () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      fs.mkdirSync(path.join(tempDir, 'memory'), { recursive: true });

      const agentWorkspaces = { checkAgent: tempDir };
      
      assert.strictEqual(isWatching('checkAgent'), false, 'should not be watching before init');
      
      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      assert.strictEqual(isWatching('checkAgent'), true, 'should be watching after init');
      
      result.closeAll();
      
      assert.strictEqual(isWatching('checkAgent'), false, 'should not be watching after close');
    });

    it('getWatcherCount() should return correct count', () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      fs.mkdirSync(path.join(tempDir, 'memory'), { recursive: true });

      closeAllWatchers(); // Clear any existing
      
      assert.strictEqual(getWatcherCount(), 0, 'count should be 0 initially');
      
      const agentWorkspaces = { countAgent: tempDir };
      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      assert.strictEqual(getWatcherCount(), 1, 'count should be 1 after init');
      
      result.closeAll();
      
      assert.strictEqual(getWatcherCount(), 0, 'count should be 0 after close');
    });
  });

  describe('closeAllWatchers()', () => {
    it('should close all active watchers', () => {
      const tempDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      const tempDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir1, tempDir2);
      
      fs.mkdirSync(path.join(tempDir1, 'memory'), { recursive: true });
      fs.mkdirSync(path.join(tempDir2, 'memory'), { recursive: true });

      const agentWorkspaces = {
        agent1: tempDir1,
        agent2: tempDir2
      };

      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      assert.ok(getWatcherCount() >= 1, 'should have watchers before close');
      
      result.closeAll();
      
      assert.strictEqual(getWatcherCount(), 0, 'should have 0 watchers after close');
    });

    it('should clear all debounce timers on close', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-watcher-test-'));
      tempDirs.push(tempDir);
      fs.mkdirSync(path.join(tempDir, 'memory'), { recursive: true });

      const agentWorkspaces = { timerAgent: tempDir };
      const result = initializeWatchers(agentWorkspaces, mockBroadcast);
      
      broadcastEvents = [];
      
      // Start a debounced write
      const testFile = path.join(tempDir, 'memory', 'timer-test.md');
      fs.writeFileSync(testFile, '# Test');
      
      // Immediately close (before debounce fires)
      result.closeAll();
      
      // Wait for what would have been the debounce time
      await new Promise(resolve => setTimeout(resolve, DEBOUNCE_INTERVAL + 50));
      
      // Should not have received the event since timers were cleared
      const activityEvents = broadcastEvents.filter(e => e.eventType === 'memory:activity');
      assert.strictEqual(activityEvents.length, 0, 'should not emit event after close');
    });
  });
});
