import { setFlagsFromString } from 'node:v8';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Match the house baseline: turn V8's incremental marking off before the
// solver loads, so the timed run is not interrupted by the marker.
setFlagsFromString('--no-incremental-marking');

const { run } = await import('./solve.js');

// The harness mounts the cases at /input and takes answers from /output;
// under the local process driver those mounts are temp dirs named by
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR. Honor them, defaulting to the
// sandbox paths.
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const raw = JSON.parse(readFileSync(INPUT_DIR + '/cases.json', 'utf8'));
const cases = Array.isArray(raw) ? raw : raw.cases;
const answers = [];
for (const c of cases) {
  answers.push(run(c.input));
}
mkdirSync(OUTPUT_DIR, { recursive: true });
writeFileSync(OUTPUT_DIR + '/answers.json', JSON.stringify(answers));
