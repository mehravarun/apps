# Brains (roadmap step 10)

With `--brains` (or `--set brains=true` in a sweep, or the Brains checkbox on the page), each organism's hand-written decision order (flee, mate, meat, graze) is replaced by a small neural network built from its genes. The network's structure and weights evolve; nothing else about the world changes. Brains are off by default, and with them off the engine still reproduces v8 exactly.

Code: `src/engine/brain.ts` (the genome, mutation, crossover, distance and evaluation) and `src/engine/brainAgent.ts` (sense, think, act). Tests: `test/brain.test.ts`.

## What the brain sees and does

| Inputs (21) | |
| --- | --- |
| bias | always 1 |
| energy | −1 empty, 0 at breeding energy, 1 at twice that |
| maturity | −1 newborn … 1 full adult size |
| ready to mate | 1 or 0 |
| food underfoot | plant biomass in the current cell, 0 … 1 |
| plant, carcass, larger, smaller, partner | for each: closeness (1 at contact, 0 at the edge of sensing or none), and the sine and cosine of its direction relative to the heading |
| larger is a hunter | 1 if the nearest larger organism digests meat better than plants |

The targets are the best plant cell in sense range, the nearest carcass, the nearest organism more than 1.3× larger, the nearest organism 1.3× smaller (hidden by thick plants unless close, never close family), and, when ready to mate, the nearest ready and compatible partner.

| Outputs (4) | Effect |
| --- | --- |
| turn | heading changes by output × 0.4 radians per tick |
| speed | (output + 1) ÷ 2 of the organism's top speed |
| attack | above `BRAIN_ACT_THRESHOLD`: attack the nearest smaller organism if touching it |
| mate | above `BRAIN_ACT_THRESHOLD`: mate with the partner if touching it |

## Designed and evolved

The project rule is "design the physics, not the organisms". In brain mode:

| Evolved now (was designed) | Still designed (physics) |
| --- | --- |
| When to flee, chase, graze, scavenge, hunt or seek a mate | What each sense reports, and that these 21 exist |
| How fast to move in each situation | Eating whatever is underfoot or within reach is automatic; its value depends on the carnivory gene |
| Whether a grazer ever attacks (the `MIN_MEAT` and `MIN_HUNT` thresholds no longer apply) | The hunt contest, and that only organisms 1.3× smaller can be eaten |
| | Close family is never eaten (kin recognition) |
| | Cloning after 600 ticks ready to breed without mating. The hand-written order counts only ticks with no partner in range, so brains reach this fallback more easily |
| | A brain's energy cost: 0.00005 per connection and 0.0005 per hidden neuron per tick |

Kin recognition and the cloning fallback are the next candidates to move into the evolved column (roadmap step 9 covers cloning).

## How brains evolve

The method follows NEAT (Stanley and Miikkulainen, 2002), with the handoff's two deliberate differences.

- **Start minimal.** Founders have every input wired to every output (84 connections, no hidden neurons) with weights uniform in ±`BRAIN_INIT_WEIGHT`.
- **Innovation numbers.** Each new connection gets a permanent number the first time it appears anywhere in the run, and the same split of the same connection always gets the same neuron. Two brains can then be lined up gene by gene.
- **Mutation, per birth (at 10% mutation):**
  - each weight has an 80% chance of a nudge of up to ±0.5, and a 2% chance of being replaced;
  - 5% chance of a new connection;
  - 3% chance of a new neuron that splits a connection (in-weight 1, out-weight the old weight, so behaviour barely changes at first);
  - 1% chance of switching a connection on or off.

  At other mutation settings, the size of a nudge and all the chances scale in proportion, except the 80% chance of a nudge.
- **Loop-free.** A new connection is never allowed to close a loop, so a network is evaluated in one pass per tick.
- **Crossover without fitness.** Textbook NEAT takes extra genes from the fitter parent. Here there is no fitness score; survival and breeding in the world are the only test, as in rtNEAT. So the child takes its structure from one parent picked at random, and each connection both parents have takes its weight from either.
- **No NEAT species.** NEAT normally protects new structure by making networks compete only within their own group. Here the sim already gets species from mating compatibility, and in brain mode genetic distance includes brain distance:

  ```
  distance = sqrt(genes² + (0.5 × brain)²)
  brain    = share of connections not shared + 0.4 × mean weight difference on shared ones
  ```

  So very different brains stop interbreeding. The effect is modest so far: in three 4× worlds after 20 sim-minutes, brain distance ruled out 6–23% of the pairs that genes alone would have let mate. Species detection uses the same distance, with a member's brain standing in for the species' brain, since brains can't be averaged. Whether NEAT's own protection helps is a later experiment.

## Logging

In brain mode the log gains two columns at the end: `brainHidden` and `brainConnections`, the mean hidden neurons and enabled connections per organism. Logs without brains are unchanged. `summarise.py` reports both at the end of each run.

## First experiment: do random minimal brains survive?

**Often not in the 1× world (24 of 40 runs died out), usually in the 4× world (6 of 40).** Founders get random weights, so most do nothing useful, and the question was whether selection gets going before the population dies.

Settings not listed are the defaults: no seasons, no genome layer, no immigration, starting weights ±1, action threshold 0.5, 60 sim-minutes. Hand-written runs use the same seeds.

| World and energy | Runs with brains | Brains: extinct | Brains: median organisms at 60 min | Hand-written: extinct | Hand-written: median |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1×, classic | 20 | 10 | 5 | 1 of 10 | 183 |
| 1×, realistic | 20 | 14 | 0 | 0 of 10 | 129 |
| 4×, classic | 20 | 1 | 517 | 0 of 20 | 409 |
| 4×, realistic | 20 | 5 | 571 | 0 of 20 | 420 |

**The start is a deep bottleneck.** In the 4× world the median population falls from 480 to about 40 (classic) or 21 (realistic) within 5–10 sim-minutes, and extinctions came between 11 and 29 minutes. Worlds that get through grow past the hand-written ones, probably because nothing hunts them.

**Early on they barely breed.** Per 4× classic world, over the first 2 sim-minutes:

| | Sexual births | Clones | Starved | Eaten |
| --- | ---: | ---: | ---: | ---: |
| Brains | 27 | 123 | 212 | 180 |
| Hand-written | 598 | 21 | 24 | 0 |

### The action threshold

`BRAIN_ACT_THRESHOLD` is how high the attack or mate output must be before the organism acts. **At the default starting weights it makes no difference to survival:** 30 of 80 worlds died out with 0, and 30 of 80 with 0.5.

| Starting weights | World and energy | Extinct, threshold 0 | Extinct, threshold 0.5 |
| --- | --- | ---: | ---: |
| ±1 (default) | 1×, classic | 10 of 20 | 10 of 20 |
| ±1 (default) | 1×, realistic | 13 of 20 | 14 of 20 |
| ±1 (default) | 4×, classic (by 35 min) | 3 of 20 | 1 of 20 |
| ±1 (default) | 4×, realistic (by 35 min) | 4 of 20 | 5 of 20 |
| ±0.2 | 1×, classic | 13 of 20 | 7 of 20 |
| ±0.2 | 1×, realistic | 18 of 20 | 11 of 20 |

It does help with small starting weights (31 of 40 against 18 of 40; of the 15 seeds where the outcome differed, 14 favoured 0.5; p = 0.001). Small weights give outputs near 0, which a threshold of 0.5 blocks and a threshold of 0 lets through about half the time. But small weights with 0.5 aren't clearly better than the default weights with 0.5 (18 against 24 of 40, p = 0.21).

### Immigration

With immigration on, 0 of 40 worlds died out in the 4× runs, and 0 of 40 in the 1× runs. It only acts below 10 organisms, so it changes nothing in a world that never gets that low. In the 1× world it leaves small populations: a median of 87 at the default settings.

### What brains evolved, and didn't

- **Grazers keep killing each other.** Being eaten is 43–46% of deaths in the 4× world, though no organism in any of the 320 brain runs ever became a hunter (carnivory averages 0.05). Attacks per organism rise rather than fall, from about 0.8 to 1.3 per sim-minute between minutes 10 and 60. A likely reason, not tested: at that carnivory a kill gains about 4 energy and a miss costs 2, so with 40% success an attack roughly breaks even and there is little to select against. Until brains, `MIN_HUNT` prevented this; it was added after v4's first draft collapsed the same way.
- **They mostly clone.** 19% of births are sexual in the 4× world, against 82–87% hand-written. The share rises to about 26% by minute 30, then falls to 14% by minute 60. Part of the gap may come from the looser cloning rule above.
- **Networks barely grow:** about 1.2–1.3 hidden neurons and 84 connections per organism after an hour.

Whether brains get *better* at anything hasn't been measured. Survival after the bottleneck shows the survivors are viable, not that selection improved them. A test would put evolved brains and random ones into the same world.

### Reproducing this

Sweeps aren't committed (`sweeps/` is git-ignored); runs are deterministic, so these commands recreate them exactly:

```sh
npm run sweep -- --out sweeps/brains-4x    --world 4 --set brains=true --set immigration=false,true --set BRAIN_ACT_THRESHOLD=0.5
npm run sweep -- --out sweeps/threshold-4x --world 4 --ticks 126000 --set brains=true --set BRAIN_ACT_THRESHOLD=0
npm run sweep -- --out sweeps/threshold-1x --set brains=true --set BRAIN_ACT_THRESHOLD=0,0.5 --set BRAIN_INIT_WEIGHT=0.2,1
npm run sweep -- --out sweeps/brains-survival --seeds 1-10 --energy classic --set brains=true --set immigration=false,true --set BRAIN_ACT_THRESHOLD=0,0.5 --set BRAIN_INIT_WEIGHT=1,0.2
npm run sweep -- --out sweeps/control-4x   --world 4 --set brains=false
npm run sweep -- --out sweeps/control-1x   --seeds 1-10 --set brains=false
```

## Open questions

1. **Do brains improve?** Compare evolved brains with random ones in the same world.
2. **Why doesn't pointless killing get selected out?** Raise the price of a failed attack (`FAIL_COST`) and see whether attacks fall and populations survive the start better. That changes the physics, not the organisms.
3. **Does mate-seeking evolve** if cloning is harder (first by matching the hand-written cloning rule, then roadmap step 9)?
4. **Why don't hunters evolve?** Possibly because chasing pays nothing until carnivory is already high, so the two must rise together.
5. **Does NEAT's protection of new structure help networks grow?**
