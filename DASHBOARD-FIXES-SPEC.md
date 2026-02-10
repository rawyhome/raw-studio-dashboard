# TASK-008: Dashboard Fixes — Agent Details, Missing Ops, Inbox Clear, Panel Collapse

## Fix 1: Clickable Agent Cards (Left Panel)
When clicking an agent card in the left panel, expand it to show a detailed view:

**Expanded card contents:**
- **Recent tasks**: All tasks assigned to this agent from tasks.json (status, title, date)
- **Delegations**: Tasks delegated TO this agent (from tasks.json, assignee field)
- **Collaborations**: Collabs where this agent was initiator OR tagged (from /api/collabs)
- **Help given**: Collabs where this agent was the responder (helped someone else)
- **Last activity**: Latest memory file entry timestamp

**UX:**
- Click agent card → card expands downward pushing others down
- Click again → collapse back to compact view
- Only one agent expanded at a time (accordion style)
- Expanded view uses same Claude design (solid cards, no glass)

**Backend:** Add `GET /api/agents/:name/details` endpoint that returns:
```json
{
  "agent": "dev",
  "tasks": [...],
  "collabs": { "initiated": [...], "helped": [...] },
  "lastActivity": "2026-02-10T18:30:00Z"
}
```

## Fix 2: Add Ops to Backend
In `server.js`, add Ops to `AGENT_WORKSPACES`:
```js
const AGENT_WORKSPACES = {
  dev: '/Users/rawy/.openclaw/workspace-dev',
  scout: '/Users/rawy/.openclaw/workspace-scout',
  content: '/Users/rawy/.openclaw/workspace-content',
  ops: '/Users/rawy/.openclaw/workspace-ops'
};
```
Also add to `AGENT_SESSION_PATHS` if not already there.

## Fix 3: "Read All" Button in Inbox
- Add a "Read all" button at the top-right of the CEO Inbox panel header
- Style: ghost button, small, text-secondary color, hover shows accent
- Clicking it: marks all inbox items as read (visually dims them / moves to "Recent Decisions")
- Store read state in localStorage (`dashboard-inbox-read`) so it persists across refreshes
- Unread items have a subtle left border accent color; read items don't

## Fix 4: Panel Collapse Buttons
- Add a collapse/expand toggle button to both Left (Agents) and Right (Inbox) panel headers
- Icon: `«` to collapse, `»` to expand (or similar chevron)
- **Collapsed state:** Panel shrinks to ~48px wide, showing only the toggle button
- Center panel (timeline) takes the freed space
- Store collapsed state in localStorage (`dashboard-panel-left`, `dashboard-panel-right`)
- Smooth CSS transition (200ms ease)

## Style
- All new elements follow Claude design language from MISSION-CONTROL-SPEC.md
- Colors: same palette (#1a1a2e, #2a2a3e, #d4a574, etc.)
- No blur, no shadows, solid backgrounds
