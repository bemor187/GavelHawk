# GavelHawk

Chrome MV3 extension, plain JS, no build step; load unpacked from the repo root.
Today: GovDeals. Goal: one dashboard for every auction you watch, bid on, win or lose, across many sites.

**Start every session by reading `HANDOFF.md`.** It is self-contained: current state, task queue,
blockers, rules and the session loop. `ROADMAP.md` has milestones, checks and loops.

- Follow the session loop in `HANDOFF.md`: pull, claim a task, work, run checks, update `HANDOFF.md`,
  `ROADMAP.md` and `promotion.md`, pull --rebase, push.
- Site page-layout knowledge belongs in `src/sites/<site>/adapter.js` (contract: `src/sites/adapter-contract.md`). Don't scatter selectors.
- After adding/changing a `src/sites/<site>/site.json`, run `node tools/gen-manifest.js`. Run `bash tests/check.sh` before every push.
- ZIP / radius / tax / premium are defaults in `src/shared/cost.js` and must stay user-editable in Settings.
- Never place a real bid the owner hasn't approved.
