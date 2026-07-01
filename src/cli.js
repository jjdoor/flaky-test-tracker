'use strict';
const { parseArgs } = require('util');
const storage = require('./storage');
const analyzer = require('./analyzer');
const quarantine = require('./quarantine');

const USAGE = `flaky-tracker <command> [options]

Commands:
  record <testId> <pass|fail>     Record one test run result
  rank [--window N]               List tests ranked by flip rate (desc)
  show <testId> [--window N]      Show history/flipRate/quarantine status for one test
  quarantine <testId>             Mark a test as quarantined
  unquarantine <testId>           Remove a test from quarantine
  export-quarantine [--format list|csv]   Print quarantined test ids

Global options:
  --file <path>   Data file path (default: ./.flaky-tracker/data.json)
`;

function fail(message) {
  process.stderr.write(message + '\n');
  process.exitCode = 1;
}

function parseOptions(argv, options) {
  return parseArgs({ args: argv, options, allowPositionals: true, strict: false });
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

// 解析 --window 值：未提供返回 0（不限制），提供了必须是非负整数，否则视为无效输入
function parseWindow(raw) {
  if (raw === undefined) return { ok: true, value: 0 };
  if (!/^\d+$/.test(raw)) return { ok: false };
  return { ok: true, value: parseInt(raw, 10) };
}

function cmdRecord(argv, file) {
  const { positionals } = parseOptions(argv, {});
  const [testId, status] = positionals;
  if (!testId || (status !== 'pass' && status !== 'fail')) {
    fail('用法: flaky-tracker record <testId> <pass|fail>');
    return;
  }
  const store = storage.load(file);
  if (!hasOwn(store.runs, testId)) store.runs[testId] = [];
  store.runs[testId].push({ status, ts: Date.now() });
  storage.save(store, file);
  process.stdout.write(`recorded ${testId}=${status}\n`);
}

function cmdRank(argv, file) {
  const { values } = parseOptions(argv, { window: { type: 'string' } });
  const parsedWindow = parseWindow(values.window);
  if (!parsedWindow.ok) {
    fail(`--window 必须是非负整数，收到: ${values.window}`);
    return;
  }
  const windowSize = parsedWindow.value;
  const store = storage.load(file);
  const rows = analyzer.rankTests(store.runs, windowSize);
  if (rows.length === 0) {
    process.stdout.write('(no data)\n');
    return;
  }
  for (const row of rows) {
    const q = quarantine.isQuarantined(store, row.testId) ? ' [quarantined]' : '';
    process.stdout.write(
      `${row.testId}\tflipRate=${row.flipRate.toFixed(3)}\tobservations=${row.observations}${q}\n`
    );
  }
}

function cmdShow(argv, file) {
  const { positionals, values } = parseOptions(argv, { window: { type: 'string' } });
  const [testId] = positionals;
  if (!testId) {
    fail('用法: flaky-tracker show <testId>');
    return;
  }
  const parsedWindow = parseWindow(values.window);
  if (!parsedWindow.ok) {
    fail(`--window 必须是非负整数，收到: ${values.window}`);
    return;
  }
  const windowSize = parsedWindow.value;
  const store = storage.load(file);
  if (!hasOwn(store.runs, testId)) {
    fail(`未找到测试: ${testId}`);
    return;
  }
  const history = store.runs[testId];
  const rate = analyzer.flipRate(history, windowSize);
  const q = quarantine.isQuarantined(store, testId);
  process.stdout.write(`testId: ${testId}\n`);
  process.stdout.write(`observations: ${history.length}\n`);
  process.stdout.write(`flipRate: ${rate.toFixed(3)}\n`);
  process.stdout.write(`quarantined: ${q}\n`);
  process.stdout.write('history:\n');
  for (const entry of history) {
    process.stdout.write(`  ${new Date(entry.ts).toISOString()}\t${entry.status}\n`);
  }
}

function cmdQuarantine(argv, file, on) {
  const { positionals } = parseOptions(argv, {});
  const [testId] = positionals;
  if (!testId) {
    fail(`用法: flaky-tracker ${on ? 'quarantine' : 'unquarantine'} <testId>`);
    return;
  }
  const store = storage.load(file);
  if (on) quarantine.add(store, testId);
  else quarantine.remove(store, testId);
  storage.save(store, file);
  process.stdout.write(`${testId} ${on ? 'quarantined' : 'unquarantined'}\n`);
}

function cmdExportQuarantine(argv, file) {
  const { values } = parseOptions(argv, { format: { type: 'string' } });
  const format = values.format === 'csv' ? 'csv' : 'list';
  const store = storage.load(file);
  const out = quarantine.exportList(store, format);
  if (out) process.stdout.write(out + '\n');
}

function extractFileOption(argv) {
  const eqIdx = argv.findIndex((a) => a.startsWith('--file='));
  if (eqIdx !== -1) {
    const file = argv[eqIdx].slice('--file='.length);
    const rest = argv.slice(0, eqIdx).concat(argv.slice(eqIdx + 1));
    return { file, rest, error: file ? null : '--file= 不能为空' };
  }
  const idx = argv.indexOf('--file');
  if (idx === -1) return { file: undefined, rest: argv, error: null };
  const file = argv[idx + 1];
  if (file === undefined) {
    return { file: undefined, rest: argv, error: '--file 缺少路径参数' };
  }
  const rest = argv.slice(0, idx).concat(argv.slice(idx + 2));
  return { file, rest, error: null };
}

function main(argv) {
  const [command, ...rest0] = argv;
  const { file, rest, error } = extractFileOption(rest0);
  if (error) {
    fail(error);
    return;
  }

  switch (command) {
    case 'record':
      return cmdRecord(rest, file);
    case 'rank':
      return cmdRank(rest, file);
    case 'show':
      return cmdShow(rest, file);
    case 'quarantine':
      return cmdQuarantine(rest, file, true);
    case 'unquarantine':
      return cmdQuarantine(rest, file, false);
    case 'export-quarantine':
      return cmdExportQuarantine(rest, file);
    case undefined:
    case '-h':
    case '--help':
      process.stdout.write(USAGE);
      return;
    default:
      fail(`未知命令: ${command}\n\n${USAGE}`);
  }
}

module.exports = { main, USAGE };
