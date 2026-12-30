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

## File claims (owner rule, 2026-12-30)

All agents (Claude, GrokBot / Grok, local models, any other) coordinate through comments on GitHub issues and PRs. Before changing any file:
1. Check open issues and PRs for an active `CLAIM` comment on it.
2. If it is free, post your own `CLAIM` comment listing your files on your issue (or draft PR), then start.
3. The first claim on a file wins. If a file is taken, do not touch it: go back and pick another task.

Claims end when the PR merges or closes, on a `RELEASE` comment, or after 24 hours with no push or comment. Full protocol: [AGENT_CLAIMS.md](AGENT_CLAIMS.md).

Shared logs in this repo, never claimed (add only your own entry): `HANDOFF.md`, `promotion.md`.
