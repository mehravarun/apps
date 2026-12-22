import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/engine/config.js';
import { mulberry32 } from '../src/engine/rng.js';
import {
  BrainRegistry, N_IN, N_OUT, OUT_TURN, addConnection, addNeuron, brainDistance, compile,
  inheritBrain, randomBrain, think, type Brain,
} from '../src/engine/brain.js';
import { World } from '../src/engine/world.js';

const C = DEFAULT_CONFIG;
const run = (b: Brain, inputs: number[]) => {
  const net = compile(b), out = new Float64Array(N_OUT), values = new Float64Array(net.nodes);
  const inp = new Float64Array(N_IN); inputs.forEach((v, i) => inp[i] = v);
  think(net, inp, values, out);
  return Array.from(out);
};
const sortedByInnov = (b: Brain) => b.conns.every((x, i) => i === 0 || b.conns[i - 1].innov < x.innov);

describe('brain genome', () => {
  it('founders start minimal: every sense wired to every action, no hidden neurons', () => {
    const b = randomBrain(mulberry32(1), C);
    expect(b.hidden).toEqual([]);
    expect(b.conns.length).toBe(N_IN * N_OUT);
    expect(b.conns.map(x => x.innov)).toEqual(Array.from({ length: N_IN * N_OUT }, (_, i) => i));
    expect(b.conns.every(x => Math.abs(x.w) <= C.BRAIN_INIT_WEIGHT)).toBe(true);
  });

  it('computes tanh of the weighted sum', () => {
    const b: Brain = { hidden: [], conns: [{ innov: 0, from: 0, to: N_IN + OUT_TURN, w: 0.5, on: true }] };
    expect(run(b, [1])[OUT_TURN]).toBeCloseTo(Math.tanh(0.5), 12);
    b.conns[0].on = false;
    expect(run(b, [1])[OUT_TURN]).toBe(0);
  });

  it('a new neuron replaces a connection with two, the old one switched off', () => {
    const reg = new BrainRegistry(), rand = mulberry32(3);
    const b: Brain = { hidden: [], conns: [{ innov: 0, from: 0, to: N_IN, w: 0.8, on: true }] };
    expect(addNeuron(rand, reg, b)).toBe(true);
    expect(b.hidden.length).toBe(1);
    expect(b.conns.filter(x => x.on).length).toBe(2);
    expect(b.conns.find(x => x.innov === 0)!.on).toBe(false);
    expect(run(b, [1])[0]).toBeCloseTo(Math.tanh(0.8 * Math.tanh(1)), 12);
    expect(sortedByInnov(b)).toBe(true);
  });

  it('the same mutation in two brains gets the same innovation numbers', () => {
    const reg = new BrainRegistry();
    const make = (): Brain => ({ hidden: [], conns: [{ innov: 0, from: 0, to: N_IN, w: 1, on: true }] });
    const a = make(), b = make();
    addNeuron(mulberry32(1), reg, a); addNeuron(mulberry32(2), reg, b);
    expect(a.hidden).toEqual(b.hidden);
    expect(a.conns.map(x => x.innov)).toEqual(b.conns.map(x => x.innov));
  });

  it('stays loop-free and keeps genes sorted however much it grows', () => {
    const reg = new BrainRegistry(), rand = mulberry32(11);
    let b = randomBrain(rand, C);
    for (let i = 0; i < 400; i++) {
      if (rand() < 0.5) addConnection(rand, C, reg, b); else addNeuron(rand, reg, b);
      b = inheritBrain(rand, C, reg, b, null, 0.1);
    }
    expect(b.hidden.length).toBeGreaterThan(20);
    expect(sortedByInnov(b)).toBe(true);
    const net = compile(b);                          // every hidden neuron gets a place in the order
    expect(net.order.length).toBe(b.hidden.length + N_OUT);
    expect(run(b, Array(N_IN).fill(0.5)).every(Number.isFinite)).toBe(true);
  });

  it('a sexual child has the structure of one parent', () => {
    const reg = new BrainRegistry(), rand = mulberry32(5);
    const a = randomBrain(rand, C), b = randomBrain(rand, C);
    addNeuron(rand, reg, a); addNeuron(rand, reg, a); addConnection(rand, C, reg, b);
    for (let i = 0; i < 20; i++) {
      const child = inheritBrain(rand, C, reg, a, b, 0);   // no mutation: structure is inherited only
      const innovs = child.conns.map(x => x.innov).join();
      expect([a, b].map(p => p.conns.map(x => x.innov).join())).toContain(innovs);
    }
  });

  it('distance is zero for identical brains, symmetric, and grows with differences', () => {
    const rand = mulberry32(8), reg = new BrainRegistry();
    const a = randomBrain(rand, C), b = randomBrain(rand, C);
    const copy = inheritBrain(rand, C, reg, a, null, 0);
    expect(brainDistance(C, a, copy)).toBe(0);
    expect(brainDistance(C, a, b)).toBeCloseTo(brainDistance(C, b, a), 12);
    const grown = inheritBrain(rand, C, reg, a, null, 0);
    addNeuron(rand, reg, grown);
    expect(brainDistance(C, a, grown)).toBeGreaterThan(0);
  });
});

describe('brain mode in the world', () => {
  const brainsRun = (seed: number, ticks: number) => { const w = new World({ seed, params: { brains: true } }); w.run(ticks); return w; };

  it('gives every organism a brain only in brain mode', () => {
    expect(new World({ seed: 1, params: { brains: true } }).agents.every(a => a.brain)).toBe(true);
    expect(new World({ seed: 1 }).agents.every(a => a.brain === null)).toBe(true);
  });
  it('is deterministic and never calls Math.random()', () => {
    const original = Math.random;
    Math.random = () => { throw new Error('Math.random() called in the engine'); };
    try { expect(brainsRun(4, 4000).toCSV()).toBe(brainsRun(4, 4000).toCSV()); }
    finally { Math.random = original; }
  }, 120_000);
  it('adds brain columns to the log only in brain mode', () => {
    expect(brainsRun(2, 120).toCSV().split('\n')[0]).toMatch(/,brainHidden,brainConnections$/);
    const off = new World({ seed: 2 }); off.run(120);
    expect(off.toCSV().split('\n')[0]).toMatch(/,season$/);
  });
  it('founders + born − died equals the number alive', () => {
    const w = brainsRun(3, 6000), T = w.totals;
    const died = T.deaths.starved + T.deaths.eaten + T.deaths.old + T.deaths.genetic;
    expect(T.founders + T.sexualBirths + T.asexualBirths - died).toBe(w.agents.length);
  }, 60_000);
  it('attacks and mates only when the output is above BRAIN_ACT_THRESHOLD', () => {
    // tanh never exceeds 1, so a threshold of 1 rules out every attack and every mating
    const never = new World({ seed: 3, params: { brains: true }, config: { BRAIN_ACT_THRESHOLD: 1 } });
    never.run(3000);
    expect(never.totals.huntAttempts).toBe(0);
    expect(never.totals.sexualBirths).toBe(0);
    expect(brainsRun(3, 3000).totals.huntAttempts).toBeGreaterThan(0);
  }, 60_000);
  it('keeps brain mode fixed for the life of a world', () => {
    const w = new World({ seed: 1 });
    w.params.brains = true;                       // too late: founders have no brains
    w.run(60);
    expect(w.brains).toBe(false);
  });
});
