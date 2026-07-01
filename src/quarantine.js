'use strict';

function add(store, testId) {
  if (!store.quarantine.includes(testId)) store.quarantine.push(testId);
  return store;
}

function remove(store, testId) {
  store.quarantine = store.quarantine.filter((id) => id !== testId);
  return store;
}

function isQuarantined(store, testId) {
  return store.quarantine.includes(testId);
}

function exportList(store, format) {
  const list = [...store.quarantine].sort();
  if (format === 'csv') return list.join(',');
  return list.join('\n');
}

module.exports = { add, remove, isQuarantined, exportList };
