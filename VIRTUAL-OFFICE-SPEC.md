# Virtual Office View — Design & Implementation Spec

## Concept
Replace the "Team Chat" tab with a **Virtual Office** — an animated 2D office scene showing Rawy (COO/manager) and the agent team working in real-time. The CEO (Marco) watches his team operate like looking through a window into the office.

## Layout

### Office Scene (Full Width, ~500-600px height)
```
┌─────────────────────────────────────────────────────┐
│                    VIRTUAL OFFICE                     │
│                                                       │
│     ┌─────────┐              ┌─────────┐             │
│     │  🔍     │              │  ✍️     │             │
│     │  Scout  │              │ Content │             │
│     │ [idle]  │              │ [idle]  │             │
│     └─────────┘              └─────────┘             │
│                                                       │
│              ┌──────────────┐                        │
│              │   ⚙️ Rawy    │                        │
│              │  [managing]  │                        │
│              └──────────────┘                        │
│                                                       │
│     ┌─────────┐              ┌─────────┐             │
│     │  💻     │              │  🔧     │             │
│     │   Dev   │              │   Ops   │             │
│     │[working]│              │ [idle]  │             │
│     └─────────┘              └─────────┘             │
│                                                       │
└─────────────────────────────────────────────────────┘
```

### Agent Workstations
Each agent is a "desk" card positioned in the office:
- **Desk card**: 160x140px, glass card style (matches Apple redesign)
- **Avatar**: Large emoji (32px) or a small circular icon
- **Name**: Agent name below avatar
- **Status badge**: Colored dot + text (idle/working/done/error)
- **Current task**: Small text showing what they're doing (truncated to ~40 chars)
- **Task stack**: Tiny dots at bottom showing how many tasks completed today

### Rawy's Desk (Center, slightly larger)
- 200x160px, distinguished with subtle purple border glow
- Shows: "Managing" / "Delegating to Dev..." / "Reviewing Scout output..."
- Acts as the hub — all animation lines originate/terminate here

## Animations (CSS Keyframes + JS)

### 1. Idle State
- Agent desk has subtle breathing/pulse animation (opacity 0.8 → 1.0, 3s ease loop)
- Status dot: static gray

### 2. Delegation Animation (Rawy → Agent)
When a new session is detected for an agent:
- A **task card** (small pill, 80x30px) with task title appears at Rawy's desk
- Card **flies** along a curved SVG path from Rawy to the target agent (0.8s ease-out)
- On arrival: agent's status changes to "working", desk gets a subtle glow in agent color
- Status dot: pulsing agent color

### 3. Working State
- Agent desk has typing animation (three dots animating like iMessage typing indicator)
- Subtle glow in agent color around the desk card
- If we know runtime, show a small elapsed timer

### 4. Completion Animation (Agent → Rawy)
When session completes:
- A **result card** (small pill with ✅) flies back from agent to Rawy's desk (0.8s ease-out)
- Agent status returns to "idle"
- A small "completed" card stacks at the agent's desk (shows history)

### 5. Connection Lines
- Use SVG `<path>` elements (not canvas) for curved lines between Rawy and agents
- Lines are normally invisible/very faint (rgba 0.03)
- During delegation: line draws in (stroke-dashoffset animation) in agent color
- During completion: line draws back in green
- Lines fade out after animation completes

## Data Source
Use the existing `/api/agent-status` and `/api/activity` endpoints. No new backend needed.

### Polling Strategy (CRITICAL — No Flash Refresh)
- Poll `/api/agent-status` every 10 seconds (lightweight endpoint)
- Poll `/api/activity` every 30 seconds
- **DOM diffing**: Compare new data to previous state. Only update elements that changed.
- **NEVER replace innerHTML of the entire office scene**
- Update individual desk cards by targeting their specific DOM elements
- Animations trigger only on STATE CHANGES (idle→working, working→idle)

## Interaction

### Click Agent Desk → Side Panel
- Clicking any agent desk opens a slide-in panel from the right (320px wide)
- Panel shows:
  - Agent name + avatar (large)
  - Current status
  - Model being used
  - Last 5 interactions: Rawy's instruction (truncated) → Agent's result (truncated)
  - "View All" link that could switch to a full history view
- Click outside or × to close
- Panel slides in with 0.3s ease-out transform

### Click Rawy's Desk → Summary Panel
- Shows today's delegation count
- List of delegations sent today with status
- Currently waiting for / reviewing

## Integration with Existing Pages

### Navigation
- Rename "Team Chat" nav item to "Office" with 🏢 icon
- Keep Dashboard, Tasks, Analytics, Office as the 4 tabs

### The Refresh Problem (CRITICAL)
ALL views must implement incremental DOM updates, not innerHTML replacement:
1. **On initial load**: Build the full DOM once
2. **On data refresh**: Fetch new data, compare to cached previous data, update only changed elements
3. **Use a simple diffing approach**:
   ```javascript
   // Store previous state
   let prevAgentStatus = {};
   
   // On refresh, compare
   function updateOffice(newStatus) {
     for (const [agent, status] of Object.entries(newStatus)) {
       if (JSON.stringify(prevAgentStatus[agent]) !== JSON.stringify(status)) {
         // Only update this agent's desk
         updateAgentDesk(agent, status);
       }
     }
     prevAgentStatus = newStatus;
   }
   ```
4. **Apply this pattern to ALL views** (Dashboard, Tasks, Analytics) — not just Office

## Styling

Follow the Apple UI redesign already in place:
- Glass cards: `rgba(28, 28, 30, 0.65)` + `blur(40px)`, 14px radius
- No box shadows
- Subtle borders `rgba(255, 255, 255, 0.06)`
- SF Pro font stack
- Agent colors for accents only (dots, glows, text)
  - Dev: `#0a84ff`
  - Scout: `#30d158`
  - Content: `#ffd60a`
  - Ops: `#98989d`
  - Rawy: `#bf5af2`

### Office Background
- Subtle grid pattern (very faint lines, like a blueprint/floorplan)
- Or just pure black with a very subtle radial gradient in the center (suggests a room)
- Border around the office area: `rgba(255,255,255,0.04)` with 14px radius

## Files to Modify
1. **`public/style.css`** — Add office scene styles, desk cards, animations, side panel, connection SVGs
2. **`public/app.js`** — Add `renderOffice()`, desk click handlers, animation triggers, incremental update system, apply no-flash refresh to ALL views
3. **`public/index.html`** — Rename Team Chat to Office in sidebar nav

## DO NOT
- Do NOT use canvas (use CSS + SVG for animations)
- Do NOT use any external libraries
- Do NOT change server.js
- Do NOT break existing views (Dashboard, Tasks, Analytics)
- Do NOT use innerHTML replacement for refreshes (incremental updates only)

## Git
Commit: `feat(dashboard): virtual office view — animated agent workspace with delegation flows`
