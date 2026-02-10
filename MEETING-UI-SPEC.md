# Meeting Transcript UI — Design Spec

## Overview
Add a "Meetings" view to the dashboard showing autonomous agent standup transcripts. Inspired by Alex Finn's Mission Control meeting UI.

## Navigation
- Add new nav item: "Meetings" with 🤝 icon (between Office and Analytics)
- Keep all existing views working

## Data Source
- New API endpoint: `GET /api/meetings` — reads meeting JSON files from `/Users/rawy/.openclaw/workspace/meetings/`
- Each meeting is a JSON file: `standup-YYYY-MM-DD.json`
- Format:
```json
{
  "type": "standup",
  "topic": "Daily Standup — February 10",
  "date": "2026-02-10",
  "participants": ["rawy", "dev", "scout", "content", "ops"],
  "turns": [
    {
      "agent": "rawy",
      "turn": 1,
      "message": "Good morning team. Let's review yesterday's progress and plan today."
    },
    {
      "agent": "dev",
      "turn": 2, 
      "message": "Dashboard Apple UI redesign complete. Two commits shipped."
    }
  ],
  "actionItems": [
    {
      "task": "Build meeting transcript UI",
      "assignee": "dev",
      "type": "build"
    }
  ],
  "insights": [
    {
      "text": "Dashboard iterations are fast — 5min per major change",
      "source": "dev",
      "type": "insight",
      "confidence": 95
    }
  ],
  "takeaways": "Team velocity is high. Focus shifting to UI polish and autonomous features."
}
```

## Meeting List View
- Show list of past meetings as cards (date, topic, participant count, turn count)
- Most recent first
- Click a meeting card → opens the transcript

## Meeting Transcript View (Main Component)

### Header
- Label: "Standup" (or meeting type) + "• {N} turns" in muted text
- Topic as h2 below
- Row of participant badges: colored dot + agent name, pill-shaped
- Close button (×) top right

### Agent Colors & Avatars
- Rawy: purple (#bf5af2), ⚙️
- Dev: blue (#0a84ff), 💻
- Scout: green (#30d158), 🔍
- Content: yellow (#ffd60a), ✍️
- Ops: gray (#98989d), 🔧

### Conversation Turns
- Each turn: circular avatar (colored background) | Agent Name (colored, bold) | "Turn {N}" (muted) 
- Message text below in light gray, 15px, good line-height (1.6)
- Subtle separator between turns (very faint line or just spacing)
- NO chat bubble styling — just clean text like the screenshot

### Bottom Sections

#### Takeaways
- Header: "■ Takeaways" + "What came out of this conversation" (muted)
- Simple text block

#### Action Items
- Header: "⚡ ACTION ITEMS ({count})" in orange/amber
- Each item: colored dot (agent color) + task text + "Assigned to {agent} • {type}" in muted text
- Glass card background per item

#### Insights  
- Header: "🧠 INSIGHTS ({count})" in pink/magenta
- Each item: colored dot + insight text + "{agent} • {type} • {confidence}% confidence" in muted text
- Glass card background per item

## Styling
- Follow existing Apple glass theme
- Meeting transcript is a centered panel, max-width 800px
- Dark background, warm accent colors for agents
- Smooth fade-in animation on load

## Backend Addition (server.js)
Add these endpoints:
```
GET /api/meetings — list all meeting files, return metadata
GET /api/meetings/:date — return full meeting JSON
```
Read from `/Users/rawy/.openclaw/workspace/meetings/` directory.

## Files to Modify
1. `server.js` — Add `/api/meetings` and `/api/meetings/:date` endpoints
2. `public/index.html` — Add Meetings nav item
3. `public/style.css` — Meeting transcript styles
4. `public/app.js` — Meeting list + transcript rendering

## Create Sample Data
Create `/Users/rawy/.openclaw/workspace/meetings/` directory with one sample standup file so the UI has something to show.

## Git
Commit: `feat(dashboard): meeting transcript view — agent standup UI with action items and insights`
