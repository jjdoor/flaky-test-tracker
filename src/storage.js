'use strict';
const fs = require('fs');
const path = require('path');

function defaultDataPath() {
  return path.join(process.cwd(), '.flaky-tracker', 'data.json');
}

function emptyStore() {
  return { runs: Object.create(null), quarantine: [] };
}

function sanitizeRuns(runs) {
  const clean = Object.create(null);
  if (runs && typeof runs === 'object') {
    for (const key of Object.keys(runs)) {
      if (Array.isArray(runs[key])) clean[key] = runs[key];
    }
  }
  return clean;
}

function load(filePath) {
  const p = filePath || defaultDataPath();
  if (!fs.existsSync(p)) return emptyStore();
  let raw;
  try {
    raw = fs.readFileSync(p, 'utf8');
  } catch (err) {
    throw new Error(`无法读取数据文件 ${p}: ${err.message}`);
  }
  if (!raw.trim()) return emptyStore();
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`数据文件不是有效 JSON: ${p}`);
  }
  if (!data || typeof data !== 'object') return emptyStore();
  return {
    runs: sanitizeRuns(data.runs),
    quarantine: Array.isArray(data.quarantine) ? data.quarantine : [],
  };
}

function save(store, filePath) {
  const p = filePath || defaultDataPath();
  const dir = path.dirname(p);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(p, JSON.stringify(store, null, 2) + '\n', 'utf8');
}

module.exports = { defaultDataPath, emptyStore, load, save };
