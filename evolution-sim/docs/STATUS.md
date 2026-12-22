# Status and next steps

Start here when picking the project up. Updated 22 Dec 2026.

## Where things stand

| Roadmap step | State |
| --- | --- |
| 1. Port v8, headless CLI | Done, merged (PR #2) |
| 2. Sweeps and summary | Done, merged (PR #3) |
| 3. Confirm prototype findings at scale | Next. One of its settings is already run (below) |
| 4–9 | Not started |
| 10. Brains | Opt-in mode built, off by default, on branch `ccr-46baab8a-cv8d35` (not merged). First experiment done: see [BRAINS.md](BRAINS.md) |

- With brains off, the engine must match v8 exactly on all 96 baseline runs (`npm run verify`).
- The published page is still v8 (`../src/evolution-sim.html`). The TypeScript page in this folder isn't published.
- `legacy/` has no v1: it was never published, and Varun has the only copy.

## Next steps, in order

1. **Merge the brains branch** once Varun agrees.
2. **Roadmap step 3.** The roadmap allows no new biology before steps 1–5 are done; brains were an agreed exception, so further brain work should wait or be agreed too. Still to run in the 4× world, 20 seeds, both formulas: seasons on, and 3-hour runs for harmful-mutation load.
3. **Then brains again,** starting with the first two open questions in [BRAINS.md](BRAINS.md): do brains improve, and does a higher price for failed attacks stop pointless killing?

### Step 3 so far: 4× world, seasons off, 20 seeds, 60 sim-minutes

| | Classic | Realistic |
| --- | ---: | ---: |
| Extinct | 0 | 0 |
| Runs where hunters evolved | 20 | 20 |
| Runs that lost all hunters for over 5 min | 3 | 12 |
| ...and got them back within the hour | 1 | 11 |
| Lowest population: median (worst) | 153 (14) | 84 (23) |
| Highest population of any run (cap 3,600) | 1,891 | 2,724 |
| Harmful mutations per organism at 60 min | 1.3 | 1.5 |

So hunters do keep coming back under the realistic formula, and the cap isn't reached without seasons. From `sweeps/control-4x`; the command is in [BRAINS.md](BRAINS.md).

## Decisions waiting for Varun

- **Brain defaults:** keep the 0.5 action threshold now that it's known not to help at the default starting weights?
- **Order:** step 3 next, as the roadmap says, or more brain work first?
- **Energy formula:** the page defaults to classic, but the v6–v8 experiments used realistic.
- **v1:** upload `evolution_sim.html` so `legacy/` is complete.
