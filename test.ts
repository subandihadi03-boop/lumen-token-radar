// Self-check: node test.ts <snapshot.json> <output dir written by main.ts>
// Gate rules, exact recompute of every row from its shown factors, and the dashboard's own limits.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { boardIssue, buildBoard, parseSnapshot } from './lib/model.ts';

const [snapFile, out] = process.argv.slice(2);
assert.ok(snapFile && out, 'usage: node test.ts <snapshot.json> <out dir>');
const snap = parseSnapshot(readFileSync(snapFile, 'utf8'));
const a = buildBoard(snap);
assert.equal(boardIssue(a.rows, snap), null);
assert.equal(JSON.stringify(a), JSON.stringify(buildBoard(snap)), 'two builds differ');
for (const r of a.rows) {
  const m = r.model;
  assert.ok(Math.abs(Math.round(r.tvl_usd * m.multiple * m.momentum * m.durability * m.reach) - r.implied_value_usd) <= 1, `${r.slug} does not recompute`);
  assert.ok(r.implied_low_usd <= r.implied_value_usd && r.implied_value_usd <= r.implied_high_usd, `${r.slug} band`);
  for (const s of r.farm_steps) assert.match(s, /Cost: .+ Time: /, `${r.slug} step lacks cost or time`);
}
assert.ok(!a.rows.some((r) => a.traded.some((t) => t.slug === r.slug)), 'a traded protocol is on the board');

const board = JSON.parse(readFileSync(join(out, 'board.json'), 'utf8'));
assert.equal(JSON.stringify(board.rows), JSON.stringify(a.rows), 'board.json is not the model board');
let bytes = 0;
for (const n of readdirSync(join(out, 'dashboard'))) {
  const text = readFileSync(join(out, 'dashboard', n), 'utf8');
  bytes += statSync(join(out, 'dashboard', n)).size;
  if (n.endsWith('.css') || n.endsWith('.html')) assert.ok(!/https?:\/\//.test(text), `${n} names a network address`);
}
assert.ok(bytes < 60_000, `dashboard source ${bytes} bytes, keep under the 64 KB dossier text`);
const dossier = statSync(join(out, 'dossier.json')).size;
assert.ok(dossier <= 1.5 * 1024 * 1024, `dossier ${dossier} bytes`);
console.log(`ok: ${a.rows.length} rows, dashboard ${bytes} B, dossier ${dossier} B`);
