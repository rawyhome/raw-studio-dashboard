# Nightly Dashboard Improvements — Feb 10-11, 2026

Review by Rawy (COO). Dev: implement these in priority order.

## Priority 1: UX Polish

### 1.1 Empty State Messages
Right now when there's no data, panels show nothing. Add friendly empty states:
- **Timeline empty**: "No activity yet. Tasks, collabs, and standups will appear here as the team works."
- **Inbox empty**: "Nothing needs your attention right now 👍"
- **Agent detail no tasks**: "No tasks assigned yet"
- **No collabs**: "No collaborations yet — agents will start helping each other soon"
- Style: centered, muted text, subtle icon above

### 1.2 Loading States
Add skeleton/loading indicators when data is being fetched:
- Timeline: 3 placeholder card skeletons (gray pulsing rectangles)
- Agent panel: subtle pulse on cards while loading
- Prevents the "flash of empty" on initial load

### 1.3 Relative Time Formatting
Improve time displays:
- "Just now" for < 1 minute
- "2m ago", "1h ago", "3h ago" for same day
- "Yesterday at 14:30" for yesterday
- "Feb 8 at 09:15" for older
- Auto-update relative times every 30s without full re-render

## Priority 2: Visual Improvements

### 2.1 Agent Card Active Indicator
When an agent is currently running (has an active session):
- Add a subtle animated pulse ring around their avatar
- Green glow for active, fading in/out every 2s
- CSS only, no JS animation frames

### 2.2 Timeline Card Hover Effects
- Subtle lift effect on hover (translate Y -2px, slight border color change to accent)
- 150ms transition
- Cards feel interactive and alive

### 2.3 Top Bar Enhancement
- Add a subtle gradient line below the top bar (2px, accent color fading to transparent)
- Add current time display on the right side (updates every minute)
- Format: "22:45" in monospace font

### 2.4 Standup Card Preview
In the timeline, standup cards currently show participant count + turn count. Add:
- First line of the first turn (truncated to 80 chars) as a preview
- Shows what the standup was about without clicking

## Priority 3: Functionality

### 3.1 Quick Task Actions in Timeline
Task cards in timeline should have inline action buttons (visible on hover):
- ✅ Mark as Done (if in-progress/queued)
- 🔄 Reopen (if done)
- Small icon buttons, right-aligned, appear on hover

### 3.2 Strategy Panel
The "View strategy" button in inbox should work properly:
- Opens a slide-out panel or modal with strategy.md content
- Rendered as formatted markdown
- Editable? Maybe just read-only for now

### 3.3 Keyboard Shortcuts
- `Esc` — close any open modal/panel
- `1/2/3/4` — switch timeline filters (All/Tasks/Collabs/Standups)
- `n` — open new task modal
- Show shortcuts in a small "?" tooltip

## Priority 4: Code Quality

### 4.1 Error Handling
- API calls should show a subtle error toast if they fail (bottom-right, auto-dismiss after 3s)
- Don't break the UI on API errors — graceful degradation
- Retry failed polls once before showing error

### 4.2 CSS Variables Consistency
- Audit all hardcoded colors in style.css — replace with CSS variables
- No hex codes outside :root, everything through variables

## Notes
- Keep the Claude.ai warm dark palette — don't change colors
- All changes must maintain the current 3-panel layout
- Test with both panels collapsed and expanded
- Incremental DOM updates — no full re-renders
