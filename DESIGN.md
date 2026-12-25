# Bunkly Design Direction

A living design spec for **Bunkly** — keeping the interface calm, honest, tactile, and human-crafted across every future change.

## Product & Character
- **Tone:** Calm, dependable daily attendance companion — warm academic paper, deep forest moss, and the quiet precision of a physical desk instrument.
- **Clarity first:** Strict subject-wise 75% tracking (no misleading Overall % anywhere). Dates and schedules strictly in `Asia/Kolkata` (IST).
- **Voice:** Active, plain-English, concise, and helpful. Never robotic, hype-driven, or stuffed with engineering jargon.

## Surface Hierarchy (Obsidian Instrument + Porcelain Ladder)
| Layer | Light Theme | Dark Moss Theme | Material |
| --- | --- | --- | --- |
| **Canvas (`body`)** | Warm mineral stone (`#EAE4D8`) | Obsidian moss (`#0B0E0A`) | Matte with subtle ambient top spotlight |
| **Content Cards** | Pure porcelain (`#FFFFFF`) | Deep obsidian (`#131811`) | Matte surface, hairline `1px` border, subtle two-layer shadow, optional desktop-only `.bunkly-card-glow` |
| **Inset Regions** | Soft mineral tint (`#F4F0E8`) | Quiet recess (`rgba(255,255,255,0.03–0.05)`) | Subtle hairline separation, zero double blur |
| **Instrument Stage** | Obsidian-Moss monolith (`.hero-obsidian-stage`) | Obsidian-Moss monolith (`.hero-obsidian-stage`) | Studio-lit radial spotlight (`data-mood="safe|borderline|danger"`), `.instrument-reticle` corner hairlines |
| **Floating Chrome** | Frosted warm crystal | Frosted smoked moss | **True Liquid Glass** (`-webkit-backdrop-filter` strictly before `backdrop-filter`) — reserved strictly for `DesktopNavBar`, mobile dock, `ModalPortal` sheets/modals, `LiveClassBeacon`, floating toasts, and companion/profile orbs |

## Bespoke Instrument Primitives (`src/components/ui/Instruments.jsx`)
- **`VernierGauge`:** 20 micro-graduated ticks (`0–100%` every 5%, taller ticks at 25/50/75/100), spring fill bar, luminous `75%` threshold pin, and optional `projectedValue` **Ghost-Delta** diagonal hatch for What-If simulations.
- **`AttendanceSkyline`:** Obsidian 12-subject vertical horizon equalizer sliced by a glowing `75%` laser datum line; switches to Pre-Semester Blueprint Mode (scaled by semester hours, highlighting 2×-weight labs in gold) before Day 1.
- **`HardwareSwitchGroup` & `StatusPillGroup`:** Machined tactile segmented rails with shared Framer Motion `layoutId` pill slide, `active:scale-[0.97]`, and light haptic tick (`navigator.vibrate(6)`).
- **Dashboard Time Rail & Runway View:** Vertical chronological timeline spine inside Today’s Schedule + compact Linear-style `Runway` table toggle alongside `Cards` mode.
- **Calendar Chronometer & Day Dossier:** Obsidian Semester Runway ribbon with holiday/exam break ticks + proportional attendance signature bars per day tile + obsidian-headed Editorial Day Dossier.

> **CSS Minification Rule (Critical):** Every `backdrop-filter` rule MUST declare `-webkit-backdrop-filter` strictly BEFORE unprefixed `backdrop-filter` so Tailwind v4 / LightningCSS never strips standard `backdrop-filter` in production.

## Spacing & Concentric Radii
- **Rhythm:** Strict `4px` spacing grid (`gap-2`, `gap-3`, `gap-4`, `p-4`, `p-5`, `p-6`).
- **Concentric corners:** Nested surfaces follow `innerRadius = outerRadius - padding`:
  - Cards (`rounded-[20px]` / `20px`) with `p-4` (`16px`) → inner pills/insets `rounded-xl` (`12px`) or `rounded-full`
  - Modals (`rounded-3xl` / `24px`) with `p-4`/`p-5` → inner panels `rounded-2xl` (`16px`) or `rounded-xl` (`12px`)
  - Timetable blocks (`rounded-lg` / `8px`) inside `border-spacing` grid
- **Anti-box-soup:** Separate sibling groups inside cards and settings with generous whitespace and hairline `divide-y` dividers instead of wrapping cards inside cards.

## Typography
- **Display Serif (`Fraunces`):** Page headings, modal titles, and hero headline only (`text-wrap: balance`, tight tracking `-0.02em` to `-0.025em`, weights `400–500`).
- **UI Sans (`Plus Jakarta Sans`):** All body copy, labels, buttons, badges, and filter chips (primarily weights `400` and `500`; `600` sparingly for active states and key emphasis).
- **Monospace (`JetBrains Mono`):** Strictly reserved for **course codes** (`CSLA102`), **time ranges** (`10:00–11:55`), and **JSON editors**. Never on normal UI labels, buttons, or section headings.
- **Numeric alignment:** Apply `tabular-nums` on every percentage, `attended/total` fraction, safe-bunk/recovery counter, and clock.
- **Long text safety:** Flex children carrying course names or metadata use `min-w-0` + `truncate` or `break-words` so `368px` mobile never overflows.

## Interaction & Motion
- **Explicit properties only:** Never use `transition-all` or `transition: all`. List compositor-friendly properties (`transform`, `opacity`, `background-color`, `border-color`, `color`).
- **Tactile controls:** Daily actions (`Present`, `Absent`, `History`, `All Present Today`, `Undo`, modal buttons) use `touch-action: manipulation` and subtle press feedback (`active:scale-[0.98]`), `140–200ms` ease-out.
- **No floaty gimmicks:** Static content cards do not tilt, glare, or lift (`hover:-translate-y-1`) on hover.
- **Accessibility:**
  - Always honor `@media (prefers-reduced-motion: reduce)`.
  - Always replace `outline-none` with crisp `:focus-visible` rings tuned for Light and Dark Moss.
  - Icon-only buttons carry `aria-label`; decorative SVGs carry `aria-hidden="true"`.
  - Form inputs pair with `<label htmlFor>` (or `aria-label`), `spellCheck={false}` + `autoComplete="off"` on codes/JSON/branches (never block paste).
  - Live async updates (toasts, validation) use `aria-live="polite"` / `role="status"` or `role="alert"`.
  - Native `<select>` and `<option>` declare explicit `background-color` and `color` in Dark Moss for Windows Chromium.

## Banned AI Tells
- No ALL-CAPS micro-eyebrow kickers above self-explanatory titles (keep a short context line only when it shows dynamic data like a date or live version).
- No box-inside-box nested borders or blur on every card.
- No decorative colored left-stripes (`border-l-4`) on non-alert info cards.
- No emoji icons or sparkles in UI chrome.
- No decorative pulsing dots on static badges (reserve pulsing indicators strictly for genuinely live active classes in `LiveClassBeacon` or active network sync).
- No developer jargon in user-facing copy (e.g., `"Deterministic Single or Bulk Import"`).
- No straight quotes `"` or ASCII `...` in prose (use curly quotes and `…`).
