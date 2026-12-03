# هل ستنجو؟ AI Studio — Implementation Plan

## Design direction
- **Style options:** Editorial control-room (0.06); cinematic amber command deck (0.04); utilitarian research console (0.02).
- **Chosen movement:** cinematic amber command deck — a dark, high-contrast production workspace that feels like a mission-control room for survival storytelling.
- **Core principles:** (1) RTL-first hierarchy with strong Arabic typography; (2) amber highlights reserved for action and risk; (3) dense but breathable production telemetry; (4) every major action exposes its next state.
- **Color philosophy:** near-black navy surfaces create focus and seriousness; amber signals momentum, energy, and “go”; cool slate text keeps long sessions readable; green and red are used only for operational status.
- **Layout paradigm:** a persistent right rail for navigation and identity, a wide command canvas for the current production, and narrow telemetry sidebars rather than a centered marketing grid.
- **Signature elements:** amber “mission strip” at the top, circular survival score rings, and a production queue with numbered steps and pulse indicators.
- **Interaction philosophy:** low-friction, immediate feedback; guest mode is available instantly; creating a project updates the dashboard without a page reload; autonomous mode surfaces the queue and log in place.
- **Animation:** subtle scanline glow, pulsing live indicators, smooth drawer transitions, and progress rings; no noisy motion that competes with dense Arabic copy.
- **Typography system:** Tajawal for UI and metadata, Cairo for display headings; large Arabic numerals and short, confident labels.
- **Brand essence:** an Arabic autonomous video command deck for creators who turn survival facts into watchable stories. Personality: tense, precise, capable.
- **Brand voice:** direct and cinematic. Example: “حوّل الفكرة إلى حلقة قبل أن ينفد الوقت.” / “كل ثانية محسوبة. ابدأ الآن.”
- **Wordmark & logo:** compact amber ring around a white “نجا” monogram, paired with the stacked Arabic wordmark.
- **Signature brand color:** signal amber `#F5A524`.

## Scope
Build a polished, responsive, single-page full-stack starter experience with:
- Dashboard for projects, recent production, and compact status metrics.
- Guest mode and sign-in CTA wired to the starter’s real OAuth entry point.
- New-project drawer supporting Long-Form/Short, dialect, topic, and autonomous start.
- Live autonomous production queue with progress, step states, log entries, and completion toast.
- “Channel Brain & Style Bible” drawer with editable channel and visual identity fields.
- Project cards with resume, duplicate, and delete interactions backed by local persistence for immediate preview usability.
- Script, scenes, voiceover, render, packaging, and retention sections presented as reachable workspace views.
- `/manus-routes.json` route manifest for the root and 404 route.

## Project structure
- `client/src/pages/Home.tsx`: dashboard shell, drawers, project state, queue state, and workspace panels.
- `client/src/index.css`: global RTL typography, dark studio tokens, responsive layout, cards, queue, and controls.
- `client/src/App.tsx`: route wiring and theme wrapper.
- `public/manus-routes.json`: declared page routes.
- Existing server/auth starter remains intact; the UI uses the starter OAuth entry point for real sign-in and guest mode for instant exploration.

## Second backend integration slice

The studio now exposes real Express media routes under `/api/media/*`. `server/media.ts` orchestrates free external assets and local processing: Microsoft Edge-TTS through the Python `edge-tts` worker, Pollinations Flux images with a locked BEANIE/style prompt and deterministic seed progression, FFmpeg Ken Burns + vignette assembly into H.264/AAC MP4, and three vertical Shorts exports ranked by scene score. Generated files are written into the runtime media workspace and served as downloadable URLs; this keeps the preview self-contained while leaving durable object-storage promotion as a later hardening step.
