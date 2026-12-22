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
| | Cloning after 600 ticks without a mate |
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

  All of these scale with the mutation setting.
- **Loop-free.** A new connection is never allowed to close a loop, so a network is evaluated in one pass per tick.
- **Crossover without fitness.** Textbook NEAT takes extra genes from the fitter parent. Here there is no fitness score; survival and breeding in the world are the only test, as in rtNEAT. So the child takes its structure from one parent picked at random, and each connection both parents have takes its weight from either.
- **No NEAT species.** NEAT normally protects new structure by making networks compete only within their own group. Here the sim already gets species from mating compatibility, and in brain mode genetic distance includes brain distance:

  ```
  distance = sqrt(genes² + (0.5 × brain)²)
  brain    = share of connections not shared + 0.4 × mean weight difference on shared ones
  ```

  So different brains stop interbreeding. Species detection uses the same distance, with a member's brain standing in for the species' brain, since brains can't be averaged. Whether NEAT's own protection helps is a later experiment.

## Logging

In brain mode the log gains two columns at the end: `brainHidden` and `brainConnections`, the mean hidden neurons and enabled connections per organism. Logs without brains are unchanged. `summarise.py` reports both at the end of each run.

## First experiment: do random minimal brains survive?

> **Under correction (22 Dec 2026).** A review against the raw runs found errors here: at the default starting weights, the 0.5 threshold made no difference to survival in the 1× world (6 of 10 extinct with and without it); extinctions came at 5–29 minutes, not only in the first few; and early deaths are mostly starvation, not attacks. Control and threshold sweeps are running; don't rely on the conclusions until this note is gone.

The question the "random minimal" choice raised: founders get random weights, so most of them do nothing useful. Does selection get going before the population dies? Settings not listed are the defaults (no seasons, no genome layer), 60 sim-minutes per run.

**What goes wrong at first.** Over the first 2 sim-minutes of a 1× classic world, random brains are on food about as often as the hand-written order, but they move faster and breed far less (12–30 births against 84–142). Deaths are 37–44 eaten and 54–62 starved, against 0 eaten and 2 starved. With no `MIN_HUNT` rule, grazers attack whatever they bump into, and few find a mate.

**1× world, classic energy, 10 seeds** (immigration × action threshold × initial weight):

| | extinct of 10 |
| --- | --- |
| threshold 0, no immigration | 4–8 |
| threshold 0.5, no immigration | fewer, but still several |
| threshold 0.5, immigration | 0 (6 of 10 above 100 organisms, median 103) |

**4× world, threshold 0.5, 20 seeds, both formulas:**

| energy | immigration | extinct of 20 | final organisms (min / median / max) |
| --- | --- | --- | --- |
| classic | off | 1 | 0 / 517 / 795 |
| classic | on | 0 | 227 / 517 / 795 |
| realistic | off | 5 | 0 / 571 / 880 |
| realistic | on | 0 | 333 / 654 / 880 |

What it shows:

- **The danger is only at the start.** Worlds that get through the first few minutes recover to populations close to the hand-written behaviour's, so selection on brains works.
- **A 0.5 action threshold helps.** A random output then attacks or mates only about a quarter of the time instead of half, so founders kill each other less. Brain mode now uses 0.5 by default (`BRAIN_ACT_THRESHOLD`).
- **More founders help** (the 4× world starts with 4× as many), and the realistic formula is harsher on brains than the classic one.
- **Immigration removes extinction entirely**, but organisms from outside then prop up the numbers, which blurs what evolution did. It stays a user choice.
- **Brains mostly clone.** Only about 19–20% of births are sexual in every setting (the hand-written behaviour seeks partners). Seeking a mate has not evolved within an hour, and cloning after 600 ticks works without it.
- **No hunters evolved** in any of the 120 runs, and brains barely grow: about 1.2–1.3 hidden neurons and 84 connections per organism after an hour. Structural mutation is slow at a 10% mutation rate.

Sweeps: `sweeps/brains-survival` (1×) and `sweeps/brains-4x` (4×), both summarised with `summarise.py`. Neither is committed (sweeps are in `.gitignore`).

## Open questions

- Does mate-seeking evolve if cloning is harder (roadmap step 9) or runs are longer?
- Why don't hunters evolve? Candidate: a random brain gets no reward from chasing until its carnivory gene is already high, and the two have to rise together.
- Does NEAT's own protection of new structure (fitness sharing within NEAT species) make brains grow?
