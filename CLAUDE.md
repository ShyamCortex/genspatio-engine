# CLAUDE.md — GenSpatio Generator work

This repo (`ITI/`) is the **engine**: Vite + React + three + R3F + zustand, Vitest in Node.
The Generator turns a written SOP into a module the engine plays. Read before any phase:
`docs/generator/AUDIT.md` (facts from code) and `docs/generator/PLAN.md` (phases, decisions,
status).

## Hard rules
- **One branch per phase** (`phase-<id>-<name>`). Commit at the end of the phase with a clear
  message. Never commit to `main` directly after Setup.
- **Never break LOTO or Fire.** Run `npx vitest run` before and after. Report both counts.
  `src/engine/machine/*` and `src/modules/{loto,fire-response}/**` are read-only unless the user
  says otherwise.
- **Smallest change that meets the phase's "done when".** No extra features, no refactors on the side.
- **Don't touch the marketing repo** (`C:\Users\user\Downloads\genspatio`).
- **Don't touch `src/modules/villa-30x40-east`** (construction, out of scope) unless asked.
  If the Generator ever needs it, stop and say so.
- **Don't invent facts, numbers or assets.** Unknown = write "UNKNOWN". Catalog entries come
  from reading real renderer code. Performance numbers come only from measurement.
- **Secrets:** API keys live in `.env` (git-ignored). Never print, log or commit them. Read with
  `process.env`. Never paste a key into a trace, test snapshot or doc.
- Verify Claude API / SDK details with the `claude-api` skill before writing API code. Don't
  rely on memory.
- Ask before downloading files or adding any dependency not named in PLAN.md.

## How to run
- Tests: `npx vitest run` (≈30 s, 533 tests at audit time). Typecheck: `npm run typecheck`.
- Dev: `npm run dev -- --port 5181` (see `.claude/launch.json`); `?module=<id>` picks a module.
- Build: `npm run build` → `dist/<id>/index.html` per module; fails over 40 MB.
- Generator scripts run with `npx vite-node <file>` so `@engine`, `@modules`, `@assets` resolve.

## Code conventions (match the existing code)
- Pure functions for anything the machine touches: no `Date.now()`, no randomness, caller passes time.
- Long-form doc comments explaining *why*, as in `src/engine/machine/procedure.ts`.
- Ids are kebab/camel strings matching `^[a-z0-9-]+$` for module ids.
- Locales: every key in en, te and hi (parity is tested). Generated te/hi are marked draft.

## End of every phase: teach the user
The user will be interviewed on this code and must own it. Finish each phase with:
1. **Plain-English summary**: short sentences, no jargon without a definition.
2. **The 3 most important files** and what each does.
3. **One design decision** and its trade-off.
4. **3 quiz questions** (answers hidden in a collapsed `<details>` block or given after they answer).
5. **One small change for the user to make by hand**: describe it precisely, don't do it.
Then update the Status table in `docs/generator/PLAN.md`.
