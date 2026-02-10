# Dashboard Apple UI Redesign Spec

## CRITICAL: This is a CSS/HTML-first overhaul. No backend changes needed.

## Design Philosophy
Think **macOS Sequoia System Settings** meets **iOS Control Center**. Clean, spacious, minimal.

## Priority 1: CSS Overhaul (Do This First)

### Typography
- Page titles: 34px, font-weight 700, letter-spacing -0.03em (like macOS window titles)
- Section headers: 20px, font-weight 600
- Body text: 15px, font-weight 400
- Mono/data: 13px SF Mono, font-weight 500
- Large stat numbers: 48px, font-weight 200 (ultralight like Apple Weather)

### Colors — Simplify
- Background: `#000000` (pure black, keep)
- Cards: `rgba(28, 28, 30, 0.65)` with `blur(40px)` (stronger blur)
- Card borders: `rgba(255, 255, 255, 0.06)` (subtler than current)
- On hover: `rgba(255, 255, 255, 0.04)` border increase only, NO transform/translateY
- Remove ALL colored left-borders on cards (not Apple style)
- Agent colors: use ONLY as small dot indicators or text color, never as borders

### Spacing
- Card padding: 20px (was 16px)
- Gap between cards: 16px
- Section margin-bottom: 32px
- Overall page padding: 28px

### Cards — Apple Style
- Border radius: 14px (Apple's standard)
- NO box-shadow on cards (Apple uses border only, not shadows)
- Hover: subtle border brightness change, NO translateY, NO scale
- Remove `::after` gradient bars from stat cards

### Sidebar
- Width: 240px
- Background: `rgba(28, 28, 30, 0.5)` with blur(20px)
- Active item: `rgba(255, 255, 255, 0.08)` background, NO left border accent
- Active item text: white (not blue)
- Nav icons: use simple text characters or keep emojis but make them 16px
- Logo area: just "Raw Studio" text, 17px semibold, no icon

### Top Bar
- Remove "Raw Studio" brand text (already in sidebar)
- Keep clock + refresh button
- Make it 44px height (Apple standard touch target)
- Border-bottom: `rgba(255, 255, 255, 0.06)`

## Priority 2: Layout Changes

### Dashboard View
- Remove the 3 stat cards row (Tasks Today / Active Agents / Next Job) — low value, always shows 0 or 1
- Move Activity Feed to full width
- Action Items: keep but make it a simple list, not cards-in-cards
- Strategy panel: keep collapsed by default, simplify header

### Task Board
- Kanban columns: remove colored top borders
- Column headers: simple text + count badge, no background color
- Cards: clean white-on-dark, priority shown as small colored dot only
- Assignee: small pill badge (keep current style, it's fine)
- Remove card hover animations (just subtle border change)

### Team Chat
- Filter bar: use Apple **segmented control** style (connected pills, not separate buttons)
  - Active segment: solid white background, dark text
  - Inactive: transparent, gray text
- Session cards: simplify borders, remove agent-colored left borders
- Message bubbles: rounder (20px radius), lighter background
- Remove file mention badges (clutters the view)

### Analytics
- KPI cards: larger numbers, less decoration
- Bar chart: thinner bars (8px width), rounded caps, single color (accent blue)
- Comparison table: clean, no colored score bars (just the number)
- Remove token breakdown visualization (too noisy)

## Priority 3: Component Polish

### Buttons
- Primary: `#0A84FF` background, 10px radius, no box-shadow glow
- Secondary: `rgba(255,255,255,0.08)` background, 10px radius
- Height: 34px (Apple standard)
- Font: 14px, weight 500

### Modals
- Overlay: `rgba(0,0,0,0.5)` with blur(4px)
- Modal card: 14px radius, same glass card style
- Close button: simple × with no background
- Form inputs: 10px radius, `rgba(0,0,0,0.4)` background, 1px border

### Status Indicators
- Working: pulsing green dot (keep, this is fine)
- Idle: static gray dot
- Error: static red dot
- Size: 8px, not 10px

### Scrollbars
- Thinner: 6px
- Only show on hover (like macOS)

## What NOT to Change
- Keep Express + vanilla JS stack
- Keep all API endpoints
- Keep 60s auto-refresh
- Keep the data structures
- Keep mobile responsive layout
- Keep the agent-status-panel at top (but simplify styling)

## Reference
Look at:
- macOS Sequoia System Settings (dark mode)
- Apple Music (dark mode sidebar + content)
- iOS Settings app (card grouping style)

## Files to Modify
1. `public/style.css` — Main changes here (80% of work)
2. `public/index.html` — Minor: remove brand from top bar, update sidebar
3. `public/app.js` — Minor: segmented control for chat filters, remove stat cards from dashboard render

## Git
Commit message: `feat(dashboard): Apple UI redesign — clean glass, proper typography, simplified layout`
