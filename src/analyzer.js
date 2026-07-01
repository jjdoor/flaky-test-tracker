'use strict';

function windowed(history, windowSize) {
  if (!windowSize || windowSize <= 0 || windowSize >= history.length) return history;
  return history.slice(history.length - windowSize);
}

function flipRate(history, windowSize) {
  const slice = windowed(history, windowSize);
  if (slice.length < 2) return 0;
  let flips = 0;
  for (let i = 1; i < slice.length; i++) {
    if (slice[i].status !== slice[i - 1].status) flips++;
  }
  return flips / (slice.length - 1);
}

function rankTests(runs, windowSize) {
  return Object.keys(runs)
    .map((testId) => ({
      testId,
      flipRate: flipRate(runs[testId], windowSize),
      observations: windowed(runs[testId], windowSize).length,
    }))
    .sort((a, b) => b.flipRate - a.flipRate || a.testId.localeCompare(b.testId));
}

module.exports = { flipRate, rankTests, windowed };
