/* Brains (roadmap step 10): NEAT-style networks whose structure and weights are genes.
   Stanley & Miikkulainen 2002, with the handoff's two differences: no fitness score (surviving and
   breeding in the world is the only test, as in rtNEAT) and no NEAT species (mating compatibility,
   which counts brain distance, already keeps different brains apart).

   A brain is a list of connection genes. Each has an innovation number that is fixed the first time
   that connection appears anywhere in the run, so two brains can be lined up gene by gene.
   Networks start minimal (every sense wired to every action, no hidden neurons) and grow only
   through mutation: a new connection, or a connection split by a new neuron. They stay
   feed-forward: a new connection is never allowed to close a loop. */
import type { Config } from './config.js';
import type { Rand } from './rng.js';

// Senses, in input order. Each target gives closeness (1 at contact, 0 at the edge of sensing
// or when there is none) and the sine and cosine of its direction relative to the heading.
export const INPUTS = [
  'bias', 'energy', 'maturity', 'ready to mate', 'food underfoot',
  'plant: close', 'plant: sin', 'plant: cos',
  'carcass: close', 'carcass: sin', 'carcass: cos',
  'larger: close', 'larger: sin', 'larger: cos', 'larger is a hunter',
  'smaller: close', 'smaller: sin', 'smaller: cos',
  'partner: close', 'partner: sin', 'partner: cos',
] as const;
export const OUTPUTS = ['turn', 'speed', 'attack', 'mate'] as const;
export const N_IN = INPUTS.length, N_OUT = OUTPUTS.length;
export const OUT_TURN = 0, OUT_SPEED = 1, OUT_ATTACK = 2, OUT_MATE = 3;
const FIRST_HIDDEN = N_IN + N_OUT;          // node ids: inputs 0..20, outputs 21..24, hidden after
const isOutput = (id: number) => id >= N_IN && id < FIRST_HIDDEN;
const isInput = (id: number) => id < N_IN;

export interface Conn { innov: number; from: number; to: number; w: number; on: boolean }
export interface Brain {
  hidden: number[];        // hidden neuron ids
  conns: Conn[];           // sorted by innovation number
  net?: Net;               // compiled form, built on first use; never inherited
}

/* ---------- innovation numbers, shared by every brain in one world ---------- */
export class BrainRegistry {
  private conns = new Map<string, number>();
  private splits = new Map<number, number>();
  nextInnov = N_IN * N_OUT;               // the founders' full wiring uses 0 .. N_IN·N_OUT − 1
  nextNode = FIRST_HIDDEN;
  // The same new connection (or the same split) gets the same number wherever it appears
  conn(from: number, to: number) {
    const key = `${from}>${to}`;
    let id = this.conns.get(key);
    if (id === undefined) this.conns.set(key, id = this.nextInnov++);
    return id;
  }
  split(innov: number) {
    let id = this.splits.get(innov);
    if (id === undefined) this.splits.set(innov, id = this.nextNode++);
    return id;
  }
}

/* ---------- making and inheriting brains ---------- */
export function randomBrain(rand: Rand, c: Config): Brain {
  const conns: Conn[] = [];
  for (let i = 0; i < N_IN; i++) for (let j = 0; j < N_OUT; j++)
    conns.push({ innov: i * N_OUT + j, from: i, to: N_IN + j, w: (rand() * 2 - 1) * c.BRAIN_INIT_WEIGHT, on: true });
  return { hidden: [], conns };
}

// Child brain from one parent (clone) or two (sex). With two, the structure comes from one parent
// picked at random; a connection both parents have takes its weight from either at random.
// (Textbook NEAT takes the structure from the fitter parent; there is no fitness here.)
export function inheritBrain(rand: Rand, c: Config, reg: BrainRegistry, a: Brain, b: Brain | null, mutation: number): Brain {
  let child: Brain;
  if (!b) child = { hidden: a.hidden.slice(), conns: a.conns.map(x => ({ ...x })) };
  else {
    const [p, q] = rand() < 0.5 ? [a, b] : [b, a];
    const conns: Conn[] = [];
    let j = 0;
    for (const x of p.conns) {
      while (j < q.conns.length && q.conns[j].innov < x.innov) j++;
      const m = j < q.conns.length && q.conns[j].innov === x.innov ? q.conns[j] : null;
      if (!m) { conns.push({ ...x }); continue; }
      const w = rand() < 0.5 ? x.w : m.w;
      // NEAT's rule: a gene disabled in either parent is usually disabled in the child
      const on = x.on && m.on ? true : rand() >= 0.75;
      conns.push({ ...x, w, on });
    }
    child = { hidden: p.hidden.slice(), conns };
  }
  mutateBrain(rand, c, reg, child, mutation);
  return child;
}

export function mutateBrain(rand: Rand, c: Config, reg: BrainRegistry, b: Brain, mutation: number) {
  const scale = mutation / 0.1;
  for (const x of b.conns) {
    if (rand() < c.BRAIN_WEIGHT_RESET * scale) x.w = (rand() * 2 - 1) * c.BRAIN_INIT_WEIGHT;
    else if (rand() < c.BRAIN_WEIGHT_RATE)
      x.w = Math.max(-c.BRAIN_WEIGHT_MAX, Math.min(c.BRAIN_WEIGHT_MAX, x.w + (rand() * 2 - 1) * c.BRAIN_WEIGHT_STEP * scale));
  }
  if (rand() < c.BRAIN_ADD_CONN * scale) addConnection(rand, c, reg, b);
  if (rand() < c.BRAIN_ADD_NODE * scale) addNeuron(rand, reg, b);
  if (b.conns.length && rand() < c.BRAIN_TOGGLE * scale) {
    const x = b.conns[Math.floor(rand() * b.conns.length)];
    x.on = !x.on;
  }
}

function insertSorted(b: Brain, x: Conn) {
  let i = b.conns.length;
  while (i > 0 && b.conns[i - 1].innov > x.innov) i--;
  b.conns.splice(i, 0, x);
}

// Is `target` reachable from `start` along connections (on or off)? Used to keep brains loop-free.
function reaches(b: Brain, start: number, target: number) {
  const stack = [start], seen = new Set<number>([start]);
  while (stack.length) {
    const n = stack.pop()!;
    if (n === target) return true;
    for (const x of b.conns) if (x.from === n && !seen.has(x.to)) { seen.add(x.to); stack.push(x.to); }
  }
  return false;
}

// A new connection from a sense or neuron to a neuron or action, if one can be found in a few tries
export function addConnection(rand: Rand, c: Config, reg: BrainRegistry, b: Brain) {
  const sources = N_IN + b.hidden.length, targets = b.hidden.length + N_OUT;
  for (let tries = 0; tries < 20; tries++) {
    const si = Math.floor(rand() * sources), ti = Math.floor(rand() * targets);
    const from = si < N_IN ? si : b.hidden[si - N_IN];
    const to = ti < b.hidden.length ? b.hidden[ti] : N_IN + (ti - b.hidden.length);
    if (from === to || b.conns.some(x => x.from === from && x.to === to)) continue;
    if (!isInput(from) && !isOutput(to) && reaches(b, to, from)) continue;   // would close a loop
    insertSorted(b, { innov: reg.conn(from, to), from, to, w: (rand() * 2 - 1) * c.BRAIN_INIT_WEIGHT, on: true });
    return true;
  }
  return false;
}

// Split an enabled connection with a new neuron: in-weight 1, out-weight the old weight,
// so the network starts out behaving almost as before.
export function addNeuron(rand: Rand, reg: BrainRegistry, b: Brain) {
  const enabled = b.conns.filter(x => x.on);
  if (!enabled.length) return false;
  const x = enabled[Math.floor(rand() * enabled.length)];
  const node = reg.split(x.innov);
  if (b.hidden.includes(node)) return false;     // this brain already split it once
  x.on = false;
  b.hidden.push(node);
  insertSorted(b, { innov: reg.conn(x.from, node), from: x.from, to: node, w: 1, on: true });
  insertSorted(b, { innov: reg.conn(node, x.to), from: node, to: x.to, w: x.w, on: true });
  return true;
}

/* ---------- distance between brains ---------- */
// NEAT's compatibility measure: the share of connection genes the two brains don't share, plus the
// mean weight difference on the ones they do. Both lists are sorted, so one merge pass is enough.
export function brainDistance(c: Config, a: Brain, b: Brain) {
  const A = a.conns, B = b.conns;
  let i = 0, j = 0, matching = 0, diff = 0;
  while (i < A.length && j < B.length) {
    if (A[i].innov === B[j].innov) { matching++; diff += Math.abs(A[i].w - B[j].w); i++; j++; }
    else if (A[i].innov < B[j].innov) i++;
    else j++;
  }
  const n = Math.max(A.length, B.length, 1), unshared = A.length + B.length - 2 * matching;
  return c.BRAIN_DIST_DISJOINT * unshared / n + c.BRAIN_DIST_WEIGHT * (matching ? diff / matching : 0);
}

/* ---------- running a brain ---------- */
export interface Net {
  nodes: number;                 // value slots: inputs, outputs, then hidden in evaluation order
  order: Int32Array;             // slots to compute, in order: hidden neurons, then outputs
  start: Int32Array;             // incoming connections of order[k] are start[k] .. start[k+1]−1
  src: Int32Array;
  w: Float64Array;
  conns: number;                 // enabled connections, for the energy cost
  hidden: number;                // hidden neurons, for the energy cost
}

export function compile(b: Brain): Net {
  // Order hidden neurons so every neuron comes after everything that feeds it (Kahn's algorithm)
  const on = b.conns.filter(x => x.on);
  const indeg = new Map<number, number>(b.hidden.map(h => [h, 0]));
  for (const x of on) if (indeg.has(x.to) && indeg.has(x.from)) indeg.set(x.to, indeg.get(x.to)! + 1);
  const ready = b.hidden.filter(h => indeg.get(h) === 0), sorted: number[] = [];
  while (ready.length) {
    const n = ready.shift()!;
    sorted.push(n);
    for (const x of on) if (x.from === n && indeg.has(x.to)) {
      const d = indeg.get(x.to)! - 1;
      indeg.set(x.to, d);
      if (d === 0) ready.push(x.to);
    }
  }
  const slot = new Map<number, number>();
  for (let i = 0; i < FIRST_HIDDEN; i++) slot.set(i, i);
  sorted.forEach((h, k) => slot.set(h, FIRST_HIDDEN + k));
  const targets = [...sorted, ...Array.from({ length: N_OUT }, (_, j) => N_IN + j)];
  const start = new Int32Array(targets.length + 1), src: number[] = [], w: number[] = [];
  targets.forEach((t, k) => {
    start[k] = src.length;
    for (const x of on) if (x.to === t && slot.has(x.from)) { src.push(slot.get(x.from)!); w.push(x.w); }
  });
  start[targets.length] = src.length;
  return { nodes: FIRST_HIDDEN + sorted.length, order: Int32Array.from(targets.map(t => slot.get(t)!)),
           start, src: Int32Array.from(src), w: Float64Array.from(w), conns: on.length, hidden: b.hidden.length };
}

// Inputs in, outputs out (each in −1..1, tanh). `values` is scratch space of at least net.nodes.
export function think(net: Net, inputs: Float64Array, values: Float64Array, out: Float64Array) {
  values.set(inputs);
  for (let k = 0; k < net.order.length; k++) {
    let sum = 0;
    for (let i = net.start[k]; i < net.start[k + 1]; i++) sum += net.w[i] * values[net.src[i]];
    values[net.order[k]] = Math.tanh(sum);
  }
  for (let j = 0; j < N_OUT; j++) out[j] = values[N_IN + j];
}

export const enabledConnections = (b: Brain) => b.conns.reduce((n, x) => n + (x.on ? 1 : 0), 0);
