# TASK-006: Agent Collaboration & Escalation System

## Overview
Agents can ping each other for help anytime (not just standups). Tagged agent responds. If unresolved after 2 exchanges, auto-escalates to Rawy (manager). All exchanges logged and visible in dashboard.

## Backend: Collaboration Thread System

### Data Model (`/Users/rawy/.openclaw/workspace/collabs/`)
Each collaboration thread is a JSON file: `collab-{timestamp}-{initiator}.json`

```json
{
  "id": "collab-1707580800-scout",
  "created": "2026-02-10T18:30:00Z",
  "initiator": "scout",
  "tagged": "dev",
  "topic": "Need help parsing ComfyUI workflow JSON structure",
  "status": "resolved|escalated|open",
  "exchanges": [
    {
      "from": "scout",
      "to": "dev",
      "message": "I'm analyzing a ComfyUI workflow but can't parse the node connections. Can you help?",
      "timestamp": "2026-02-10T18:30:00Z",
      "round": 1
    },
    {
      "from": "dev",
      "to": "scout",
      "message": "The connections are in the 'links' array. Each link is [link_id, from_node, from_slot, to_node, to_slot, type].",
      "timestamp": "2026-02-10T18:31:00Z",
      "round": 1
    }
  ],
  "resolution": "resolved|escalated_to_rawy",
  "maxRounds": 2
}
```

### API Endpoints (server.js)

1. **GET `/api/collabs`** — List all collaboration threads, newest first. Query params: `?status=open|resolved|escalated&agent=dev`
2. **GET `/api/collabs/:id`** — Get single thread with full exchanges
3. **POST `/api/collabs`** — Create new collab thread (used by agent system)
4. **PUT `/api/collabs/:id`** — Add exchange or update status

### Escalation Rules (enforced in backend)
- Count rounds per thread (a round = initiator asks + tagged replies)
- After round 2 with no resolution → auto-set `status: "escalated"`, `resolution: "escalated_to_rawy"`
- Dashboard shows escalated threads prominently

## Frontend: Dashboard Integration

### 1. Collaboration Feed (new section in Virtual Office or sidebar)
- Live feed of active collaboration threads
- Shows: initiator avatar → tagged avatar, topic snippet, round count
- Color coding: 🟢 open, 🔵 resolved, 🟠 escalated
- Click to expand full exchange thread

### 2. Meeting View Enhancement
- Collab threads from standup context appear inline in meeting transcript
- `@mention` visual style: agent name in colored pill/badge
- Threading: indented replies under the original ping

### 3. Virtual Office Enhancement
- When Agent A pings Agent B: show animated dotted line between their desks
- Ping pulse animation on the tagged agent's workstation
- If escalated: line turns orange and routes to Rawy's central desk

### 4. Agent Status Integration
- Agent cards show "Helping Scout" or "Waiting for Dev" when in active collab
- Badge count of open collabs on each agent

## File Structure
```
/Users/rawy/.openclaw/workspace/collabs/
├── collab-1707580800-scout.json
├── collab-1707581400-dev.json
└── ...
```

## Who-To-Ask Mapping (default routing)
When an agent needs help and doesn't specify who:
- **Dev** → asks Scout (for research/context) or Rawy (for specs)
- **Scout** → asks Dev (for technical questions) or Content (for messaging)
- **Content** → asks Scout (for research data) or Dev (for technical details)
- **Ops** → asks Dev (for infrastructure) or Scout (for ecosystem info)

## Dashboard Visual Style
- Same Apple glass aesthetic as existing views
- Exchange bubbles similar to iMessage (left=initiator, right=responder)
- Escalation banner: amber/orange glass card with "⬆️ Escalated to Rawy"
- Round counter: subtle "Round 1/2" badge on each exchange pair
