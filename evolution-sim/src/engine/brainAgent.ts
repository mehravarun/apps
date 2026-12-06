/* One organism's tick in brain mode: sense, think, act, then the shared physics (finishStep).
   The network decides where to turn, how fast to go, whether to attack and whether to mate.
   What stays designed (the physics): what each sense reports, eating whatever is underfoot,
   the hunt contest, only clearly smaller organisms being edible, close family never being eaten,
   cloning after a long wait without a mate, and the energy cost of a brain. */
import { meatEff, plantEff } from './genome.js';
import { nearestCarcass } from './carcasses.js';
import { finishStep, isAdult, radius, touching } from './agent.js';
import { clone, mateWith } from './reproduction.js';
import { compile, think, OUT_ATTACK, OUT_MATE, OUT_SPEED, OUT_TURN } from './brain.js';
import type { World } from './world.js';
import type { Agent } from './types.js';

export function stepBrainAgent(w: World, a: Agent) {
  const C = w.cfg, biomass = w.plants.biomass, inp = w.brainIn, out = w.brainOut;
  const g = a.genes, pe = plantEff(C, g), me = meatEff(C, g);
  const maxV = 1.2 * g.speed, senseR = 30 * g.sense;
  a.age++;
  if (a.digest > 0) a.digest--;
  if (a.mateCooldown > 0) a.mateCooldown--;
  const ready = a.mateCooldown === 0 && isAdult(w, a) && a.energy > C.BREED_ENERGY * a.body;
  const here = w.cellAt(a.x, a.y);

  /* ---------- sense ---------- */
  inp.fill(0);
  inp[0] = 1;                                                        // bias
  inp[1] = Math.min(2, a.energy / (C.BREED_ENERGY * a.body)) - 1;    // −1 empty … 0 ready … 1 plenty
  inp[2] = 2 * a.body / g.size - 1;                                  // grown-up-ness
  inp[3] = ready ? 1 : 0;
  inp[4] = biomass[here];
  const target = (k: number, x: number, y: number, range: number) => {
    const dx = x - a.x, dy = y - a.y, rel = Math.atan2(dy, dx) - a.angle;
    inp[k] = Math.max(0, 1 - Math.hypot(dx, dy) / range);
    inp[k + 1] = Math.sin(rel);
    inp[k + 2] = Math.cos(rel);
  };
  const plant = w.plants.bestCell(w, a, senseR);
  if (plant) target(5, plant.x, plant.y, senseR);
  const carcass = nearestCarcass(w, a, senseR);
  if (carcass) target(8, carcass.x, carcass.y, senseR);
  const larger = w.hash.nearest(a, senseR, o => o.body > a.body * C.SIZE_EDGE);
  if (larger) { target(11, larger.x, larger.y, senseR); inp[14] = larger.hunter ? 1 : 0; }
  const visible = (o: Agent, d2: number) => d2 < C.COVER_RANGE ** 2 || biomass[w.cellAt(o.x, o.y)] < C.COVER_LEVEL;
  const smaller = w.hash.nearest(a, senseR, (o, d2) => a.body > o.body * C.SIZE_EDGE && visible(o, d2) && !w.isKin(a, o));
  if (smaller) target(15, smaller.x, smaller.y, senseR);
  const mateR = Math.max(senseR * 1.5, 40);
  const partner = !ready ? null : w.hash.nearest(a, mateR, o =>
    o.mateCooldown === 0 && isAdult(w, o) && o.energy > C.BREED_ENERGY * o.body && w.compatible(a, o));
  if (partner) target(18, partner.x, partner.y, mateR);

  /* ---------- think ---------- */
  const brain = a.brain!, net = brain.net ??= compile(brain);
  if (w.brainValues.length < net.nodes) w.brainValues = new Float64Array(net.nodes * 2);
  think(net, inp, w.brainValues, out);

  /* ---------- act ---------- */
  a.angle += out[OUT_TURN] * C.BRAIN_MAX_TURN;
  const v = maxV * (out[OUT_SPEED] + 1) / 2;

  let mated = false;
  if (partner && out[OUT_MATE] > C.BRAIN_ACT_THRESHOLD && touching(a, partner)) { mateWith(w, a, partner); mated = true; }
  if (ready && !mated && ++a.waiting > C.ASEXUAL_AFTER && w.params.asexual) clone(w, a);

  // Attack the nearest smaller organism if touching it and not still digesting: the same contest as v6+
  if (smaller && out[OUT_ATTACK] > C.BRAIN_ACT_THRESHOLD && a.digest === 0 && touching(a, smaller)) {
    w.counters.huntAttempts++;
    const attack = a.body ** C.HUNT_BODY_EXP * g.speed;
    const escape = smaller.body ** C.HUNT_BODY_EXP * smaller.genes.speed * C.ESCAPE_FACTOR;
    if (w.rand() < attack / (attack + escape)) {
      a.energy += (Math.max(0, smaller.energy) + C.CARCASS_VALUE * smaller.body) * me;
      smaller.dead = true; smaller.cause = 'eaten';
      a.digest = C.HANDLING_TIME;
      w.counters.huntSuccesses++;
    } else { a.digest = C.FAIL_COOLDOWN; a.energy -= C.FAIL_COST; }
  }

  // Eating is physics, not a decision: a carcass within reach is bitten (unless still digesting),
  // and plants underfoot are grazed. What it's worth depends on the carnivory gene.
  if (carcass && a.digest === 0 && me > 0 &&
      (carcass.x - a.x) ** 2 + (carcass.y - a.y) ** 2 < (radius(a) + 3) ** 2) {
    const bite = Math.min(carcass.energy, C.SCAVENGE_BITE * a.body);
    carcass.energy -= bite;
    a.energy += bite * me;
    w.counters.scavengeBites++;
  }
  if (pe > 0.01) {
    const bite = Math.max(0, Math.min(biomass[here] - C.ROOT_FLOOR, 0.008 * a.body));
    biomass[here] -= bite;
    a.energy += bite * C.PLANT_ENERGY * pe;
  }

  finishStep(w, a, v, C.BRAIN_CONN_COST * net.conns + C.BRAIN_NODE_COST * net.hidden);
}
