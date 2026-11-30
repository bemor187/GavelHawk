# GavelHawk

Chrome MV3 extension, plain JS, no build step; load unpacked from the repo root.
Today: GovDeals. Goal: one dashboard for every auction you watch, bid on, win or lose, across many sites.

**Start every session by reading `HANDOFF.md`.** It is self-contained: current state, task queue,
blockers, rules and the session loop. `ROADMAP.md` has milestones, checks and loops.

- Follow the session loop in `HANDOFF.md`: pull, claim a task, work, run checks, update `HANDOFF.md`,
  `ROADMAP.md` and `promotion.md`, pull --rebase, push.
- Site page-layout knowledge belongs in `src/content/selectors.js` (in `src/sites/<site>/` after M2). Don't scatter selectors.
- ZIP / radius / tax / premium are defaults in `src/shared/cost.js` and must stay user-editable in Settings.
- Never place a real bid the owner hasn't approved.
