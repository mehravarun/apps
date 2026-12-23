// Repeats the control runs quoted on the Crywolf page, using the engine inside src/crywolf.html.
// Usage: node scripts/crywolf-check.mjs   (about 2 minutes on 4 cores)
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const KINDS = { normal: {}, scattered: { scatter: 1 }, scrambled: { scramble: true } };
const SEEDS = [101, 102, 103, 104, 105, 106, 107, 108], STEPS = 12000, MEASURE = 2000;

if (isMainThread) {
  const jobs = SEEDS.flatMap(seed => Object.keys(KINDS).map(kind => ({ seed, kind }))), results = [];
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url));
    const next = () => jobs.length ? worker.postMessage(jobs.shift()) : resolve(worker.terminate());
    worker.on('message', r => { results.push(r); next(); }).on('error', reject);
    next();
  })));
  for (const kind of Object.keys(KINDS)) {
    const rows = results.filter(r => r.kind === kind).sort((a, b) => a.seed - b.seed);
    console.log(`${kind}: working hawk-word in ${rows.filter(r => r.warned > .5).length} of ${rows.length}`);
    for (const r of rows) console.log(`  seed ${r.seed}  sightings that warn ${r.warned.toFixed(2)}  population ${r.pop.toFixed(0)}  hawk deaths per 1,000 per step ${r.kills.toFixed(1)}`);
  }
} else {
  const html = readFileSync(new URL('../src/crywolf.html', import.meta.url), 'utf8');
  const engine = html.match(/\/\/ ENGINE[\s\S]*?(?=\/\/ END ENGINE)/)[0];
  const makeWorld = new Function(engine + 'return makeWorld')();
  parentPort.on('message', ({ seed, kind }) => {
    const w = makeWorld(seed, KINDS[kind]);
    let eaten = 0, warned = 0, pop = 0, n = 0;
    for (let t = 1; t <= STEPS; t++) {
      w.step();
      if (t === STEPS - MEASURE) eaten = w.eaten;
      if (t > STEPS - MEASURE && t % 100 === 0) { const s = w.stats(); warned += s.warned; pop += s.pop; n++; }
    }
    parentPort.postMessage({ seed, kind, warned: warned / n, pop: pop / n, kills: (w.eaten - eaten) / MEASURE / (pop / n) * 1000 });
  });
}
