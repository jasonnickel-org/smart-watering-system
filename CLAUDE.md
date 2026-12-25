# smart-watering-system - Claude
Security: read `SECURITY.md` before judging risk or reviewing a change (what is not a worry, what is guarded, what to report).
Product: read the root `PRODUCT.md` before changing any screen or flow; it records what the app does today, not new direction.
Design: read the root `DESIGN.md` before changing any screen; it records the look as built, not an owner-approved final design.
Read global `/Users/jasonnickel/.claude/CLAUDE.md`; use global skills/agents. Local-only notes below.
Project: Node.js Rachio watering controller. Hardware/live-system behavior needs explicit care and narrow verification.
Classify before edit. Opus: architecture, live-control/hardware, security, public CLI, >3 files, unclear bugs, final review. Sonnet: routine/test/docs/lint/narrow edits. Haiku: recon.
Delegation: scout for read-only mapping/tests; routine executor for <=2-file routine edits; risk reviewer for architecture/live-control/security/public contracts. Main keeps final decisions and live-control/security contracts.
Verify/report: run relevant `npm test`, `npm run lint`, `npm run check`; report files, exact command/result, unresolved risk. Stop after 3 failed attempts and reframe.
