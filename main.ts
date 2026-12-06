// Token launch radar (make.fun token-radar-01). Node 22, standard library only, no network.
//
// Reads the sealed snapshot (/input/snapshot.json, or --input <file|dir>), calibrates the value model on the
// protocols that already trade, scores every pre-token protocol, and writes to /output (or MAKEFUN_OUTPUT_DIR):
//   board.json    the ranked board the gate reads
//   data.js       the same board plus the calibration, for the static dashboard
//   dashboard/    index.html, app.css, app.js (copied)
//   screenshots/  the three captures (copied)
//   dossier.json  written last by vendor/makefun-board.ts, byte for byte what the scorer rebuilds
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { K, MODEL_VERSION, boardIssue, buildBoard, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1]! : fallback;
}

const input = arg('input', '/input');
const file = input.endsWith('.json') ? input : join(input, 'snapshot.json');
if (!existsSync(file)) {
  process.stderr.write(`radar: no snapshot at ${file}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = parseSnapshot(readFileSync(file, 'utf8'));
const { rows, cal, traded, aside } = buildBoard(snap);
const issue = boardIssue(rows, snap);
if (issue !== null) {
  process.stderr.write(`radar: board would fail the gate: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ model: MODEL_VERSION, as_of: snap.as_of, rows })}\n`);

const data = {
  as_of: snap.as_of,
  source: snap.source,
  floor_usd: snap.floor_usd,
  model: MODEL_VERSION,
  constants: K,
  protocols: snap.protocols.length,
  watchlist: snap.watchlist.length,
  calibration: cal,
  rows,
  traded,
  aside,
};
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(data)};\n`);

function copyFlat(from: string, to: string): string[] {
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).filter((n) => !n.startsWith('.') && statSync(join(from, n)).isFile()).sort();
  for (const n of names) copyFileSync(join(from, n), join(to, n));
  return names;
}

copyFlat(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFlat(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  process.stderr.write(`radar: screenshots/ holds ${shots.length} images, need 3 or 4\n`);
  process.exit(1);
}

writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const counts = rows.reduce<Record<string, number>>((a, r) => ((a[r.class] = (a[r.class] ?? 0) + 1), a), {});
process.stdout.write(`radar ${MODEL_VERSION}: ${rows.length} rows (${JSON.stringify(counts)}), calibrated on ${cal.samples} traded protocols, top ${rows[0]!.name} ${rows[0]!.implied_value_usd}\n`);
