'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const analyzer = require('../src/analyzer');
const storage = require('../src/storage');
const quarantine = require('../src/quarantine');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL - ${name}`);
    console.error(err);
  }
}

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flaky-')), 'data.json');
}

// --- analyzer: flipRate ---
test('flipRate: <2 observations => 0', () => {
  assert.strictEqual(analyzer.flipRate([]), 0);
  assert.strictEqual(analyzer.flipRate([{ status: 'pass' }]), 0);
});

test('flipRate: identical results => 0', () => {
  const h = [{ status: 'pass' }, { status: 'pass' }, { status: 'pass' }];
  assert.strictEqual(analyzer.flipRate(h), 0);
});

test('flipRate: alternating results => 1', () => {
  const h = [{ status: 'pass' }, { status: 'fail' }, { status: 'pass' }, { status: 'fail' }];
  assert.strictEqual(analyzer.flipRate(h), 1);
});

test('flipRate: known example [pass,fail,pass,pass] => 2/3', () => {
  const h = [{ status: 'pass' }, { status: 'fail' }, { status: 'pass' }, { status: 'pass' }];
  assert.strictEqual(analyzer.flipRate(h), 2 / 3);
});

test('flipRate: window trims to last N', () => {
  const h = [
    { status: 'pass' },
    { status: 'pass' },
    { status: 'pass' },
    { status: 'fail' },
    { status: 'pass' },
  ];
  assert.strictEqual(analyzer.flipRate(h, 2), 1);
});

test('rankTests: sorts descending by flipRate', () => {
  const runs = {
    stable: [{ status: 'pass' }, { status: 'pass' }],
    flaky: [{ status: 'pass' }, { status: 'fail' }, { status: 'pass' }],
  };
  const rows = analyzer.rankTests(runs);
  assert.strictEqual(rows[0].testId, 'flaky');
  assert.strictEqual(rows[1].testId, 'stable');
});

// --- storage ---
test('storage: load on missing file returns empty store', () => {
  const f = tmpFile();
  const store = storage.load(f);
  assert.deepStrictEqual(store.quarantine, []);
  assert.deepStrictEqual({ ...store.runs }, {});
});

test('storage: save then load round-trips', () => {
  const f = tmpFile();
  storage.save({ runs: { a: [{ status: 'pass', ts: 1 }] }, quarantine: ['a'] }, f);
  const store = storage.load(f);
  assert.strictEqual(store.runs.a[0].status, 'pass');
  assert.deepStrictEqual(store.quarantine, ['a']);
});

test('storage: invalid JSON throws', () => {
  const f = tmpFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, '{not json', 'utf8');
  assert.throws(() => storage.load(f));
});

// --- quarantine ---
test('quarantine: add is idempotent', () => {
  const store = storage.emptyStore();
  quarantine.add(store, 'a');
  quarantine.add(store, 'a');
  assert.deepStrictEqual(store.quarantine, ['a']);
});

test('quarantine: remove on absent id is a no-op, no throw', () => {
  const store = storage.emptyStore();
  quarantine.remove(store, 'missing');
  assert.deepStrictEqual(store.quarantine, []);
});

test('quarantine: exportList list vs csv format', () => {
  const store = { runs: {}, quarantine: ['b', 'a'] };
  assert.strictEqual(quarantine.exportList(store, 'list'), 'a\nb');
  assert.strictEqual(quarantine.exportList(store, 'csv'), 'a,b');
});

// --- cli end-to-end (Story 3.2 full-chain smoke test) ---
const { execFileSync } = require('child_process');
const BIN = path.join(__dirname, '..', 'bin', 'flaky-tracker.js');

function run(args, file) {
  const fullArgs = file ? [...args, '--file', file] : args;
  return execFileSync('node', [BIN, ...fullArgs], { encoding: 'utf8' });
}

test('cli: full chain record -> rank -> show -> quarantine -> export', () => {
  const f = tmpFile();
  run(['record', 'flaky.spec', 'pass'], f);
  run(['record', 'flaky.spec', 'fail'], f);
  run(['record', 'flaky.spec', 'pass'], f);
  run(['record', 'stable.spec', 'pass'], f);
  run(['record', 'stable.spec', 'pass'], f);

  const rankOut = run(['rank'], f);
  assert.ok(rankOut.split('\n')[0].startsWith('flaky.spec'));

  const showOut = run(['show', 'flaky.spec'], f);
  assert.ok(showOut.includes('flipRate: 1.000'));

  run(['quarantine', 'flaky.spec'], f);
  const exportOut = run(['export-quarantine'], f);
  assert.strictEqual(exportOut.trim(), 'flaky.spec');

  run(['unquarantine', 'flaky.spec'], f);
  const exportOut2 = run(['export-quarantine'], f);
  assert.strictEqual(exportOut2.trim(), '');
});

test('cli: prototype-chain testId (toString) does not crash', () => {
  const f = tmpFile();
  run(['record', 'toString', 'pass'], f);
  run(['record', 'toString', 'fail'], f);
  const showOut = run(['show', 'toString'], f);
  assert.ok(showOut.includes('observations: 2'));
});

test('cli: invalid --window rejected', () => {
  const f = tmpFile();
  run(['record', 'a', 'pass'], f);
  assert.throws(() => run(['rank', '--window', 'abc'], f));
});

test('cli: --file without value rejected, not silently ignored', () => {
  assert.throws(() => run(['rank', '--file']));
});

test('cli: --file=path syntax works', () => {
  const f = tmpFile();
  const out = execFileSync('node', [BIN, 'record', 'x', 'pass', `--file=${f}`], { encoding: 'utf8' });
  assert.ok(out.includes('recorded x=pass'));
});

test('cli: unknown command exits non-zero', () => {
  const f = tmpFile();
  assert.throws(() => run(['bogus'], f));
});

test('cli: show on unknown testId exits non-zero', () => {
  const f = tmpFile();
  run(['record', 'a', 'pass'], f);
  assert.throws(() => run(['show', 'nope'], f));
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
