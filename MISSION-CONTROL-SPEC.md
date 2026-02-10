# TASK-007: Mission Control Dashboard — Claude Style Redesign

## Overview
Complete redesign of the CEO Dashboard. Kill all tabs. Single-page Mission Control layout with 3 panels. Design language inspired by Claude.ai / Claude Code — NOT Apple glass.

## Design Language: Claude Style

### Colors (from Claude.ai actual dark mode)
- **Background:** `#2b2b26` (warm dark olive/charcoal — NOT cold navy)
- **Surface/Cards:** `#363630` (slightly lighter warm tone)
- **Surface hover:** `#40403a`
- **Sidebar bg:** `#252521` (slightly darker than main bg)
- **Primary accent:** `#5b9bf0` (Claude's blue — progress bars, links, CTAs)
- **Secondary accent:** `#4a8ae0` (slightly darker blue for hover)
- **Text primary:** `#e8e6e3` (warm white, not pure white)
- **Text secondary:** `#9a9a9a` (muted gray)
- **Text muted:** `#6a6a6a`
- **Links:** `#7ab5e6` (muted teal-blue)
- **Success:** `#4ade80` (green)
- **Warning/Escalation:** `#f59e0b` (amber)
- **Error:** `#ef4444`
- **Agent colors:** Keep existing per-agent colors for avatars/badges

### Typography
- **Font family:** `'Inter', -apple-system, system-ui, sans-serif` (clean, modern)
- **Headings:** Semi-bold (600), not ultra-light
- **Body:** Regular (400), 14px base
- **Small/labels:** 12px, text-secondary color
- **Monospace (data):** `'JetBrains Mono', 'SF Mono', monospace`

### Components
- **Cards:** Solid background (`#2a2a3e`), 1px border `rgba(255,255,255,0.06)`, 12px radius, NO blur, NO shadows
- **Buttons:** Solid fill for primary (accent color), ghost/outline for secondary
- **Badges/Pills:** Small rounded, solid background with 8px padding
- **Dividers:** 1px `rgba(255,255,255,0.06)` — subtle, not prominent
- **Scrollbars:** Thin, styled to match theme

### Anti-patterns (DO NOT)
- ❌ No `backdrop-filter: blur()` — that's Apple, not Claude
- ❌ No shadows
- ❌ No gradients on cards
- ❌ No rounded avatars with thick borders
- ❌ No animated backgrounds or particles

## Layout: Single Page, 3 Panels

```
┌─────────────────────────────────────────────────────────┐
│  Raw Studio Mission Control              🟢 All Systems  │  ← Top bar (minimal)
├──────────┬──────────────────────────┬───────────────────┤
│          │                          │                   │
│  AGENTS  │     UNIFIED TIMELINE     │    CEO INBOX      │
│  (240px) │     (flex-grow)          │    (320px)        │
│          │                          │                   │
│  Status  │  Tasks + Collabs +       │  Escalations      │
│  strip   │  Standup highlights      │  Approvals        │
│          │  interleaved, newest     │  Flagged items    │
│  Who's   │  first                   │  Quick actions    │
│  working │                          │                   │
│  Who's   │  Filterable:             │                   │
│  idle    │  [All] [Tasks] [Collabs] │                   │
│          │  [Standups]              │                   │
│  Active  │                          │                   │
│  collabs │                          │                   │
│          │                          │                   │
└──────────┴──────────────────────────┴───────────────────┘
```

### Top Bar
- Left: "Raw Studio" in semi-bold + "Mission Control" in muted text
- Right: System status indicator (🟢 green dot + "All Systems" or 🔴 + issue count)
- Height: 48px, border-bottom only
- No navigation — it's one page

### Left Panel: Agent Status (240px fixed)
- Vertical stack of agent cards (compact)
- Each card: Avatar circle (32px, agent color) + Name + Status badge
- Status options: 🟢 Active, 🔵 Idle, 🟠 Collaborating, ⚪ Offline
- If collaborating: show "Helping [agent]" or "Asking [agent]" below name
- Active collab count badge on card
- Last activity timestamp (relative: "2m ago", "1h ago")
- Subtle separator between agents

### Center Panel: Unified Timeline (flex-grow)
- **Filter bar** at top: `[All] [Tasks] [Collabs] [Standups]` — pill-style toggle buttons
- **Timeline entries** — newest first, each entry is a card:

**Task card:**
```
┌────────────────────────────────────────┐
│ 📋 TASK-006                    2m ago  │
│ Agent Collaboration System             │
│ dev → done                             │
│ Commit dd9115a                         │
└────────────────────────────────────────┘
```

**Collab card:**
```
┌────────────────────────────────────────┐
│ 💬 Collaboration              5m ago   │
│ dev → scout                            │
│ "Need help parsing workflow JSON"      │
│ Round 1/2 · 🟢 Open                   │
└────────────────────────────────────────┘
```

**Standup card:**
```
┌────────────────────────────────────────┐
│ 🤝 Daily Standup            08:30 AM   │
│ 5 participants · 8 turns               │
│ 3 action items · 2 insights            │
│ [Expand]                               │
└────────────────────────────────────────┘
```

- Clicking any card expands it inline (no modal/page change)
- Expanded task: full description, result, commit info
- Expanded collab: iMessage-style exchange bubbles (keep from TASK-006)
- Expanded standup: turn-by-turn transcript with action items highlighted

### Right Panel: CEO Inbox (320px fixed)
- Header: "Your Inbox" with count badge
- Sections (collapsible):

**🔴 Needs Attention**
- Escalated collabs (agents couldn't solve it)
- Tasks marked `needs-approval`
- Any flagged items from Rawy

**📋 Recent Decisions**
- Tasks you approved/rejected (last 7 days)
- Resolved escalations

**⚡ Quick Actions**
- "Spawn task" button (opens minimal form: title, assignee, description)
- "View strategy" button (expands strategy.md inline)

- If inbox is empty: show "Nothing needs your attention 👍" in muted text

## Responsive Behavior
- **< 1200px:** Right panel collapses to bottom drawer (pull-up)
- **< 900px:** Left panel becomes horizontal strip at top, center takes full width
- **Mobile (< 600px):** Stack everything vertically: Status strip → Inbox alerts → Timeline

## Data Sources (Backend)
- **Tasks:** `/api/tasks` (existing)
- **Collabs:** `/api/collabs` (from TASK-006)
- **Standups:** `/api/meetings` (existing)
- **Agent status:** `/api/agents` (existing)
- **Unified timeline:** NEW endpoint `GET /api/timeline` — merges tasks + collabs + standups, sorted by timestamp, supports `?filter=tasks|collabs|standups`

## Auto-Refresh
- Timeline polls every 30 seconds (incremental, append new items)
- Agent status polls every 15 seconds
- Inbox polls every 30 seconds
- NO full page reload — incremental DOM updates only (keep TASK-004's approach)

## What to DELETE
- All tab navigation (sidebar, tab buttons)
- Virtual Office view (entire file/section)
- Analytics view (premature, no data)
- Apple glass CSS (all backdrop-filter, all blur, ultra-light fonts)
- Any unused CSS/JS from previous views

## What to KEEP
- Collab exchange bubbles (iMessage style) — for expanded collab cards
- Meeting transcript rendering — for expanded standup cards
- Task card rendering — simplified for timeline
- Incremental DOM update logic
- All API endpoints (add /api/timeline, keep everything else)
