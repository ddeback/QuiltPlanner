// Shared by the module and UI runners. Recording diagnostics never determines the test result.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const directory = new URL('./scratch/', import.meta.url);

function revision(app) {
  try {
    const git = (...args) => execFileSync('git', args, { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (git('rev-parse', '--show-prefix')) return {};
    return { commit: git('rev-parse', 'HEAD'), dirty: Boolean(git('status', '--porcelain')) };
  } catch {
    return {}; // A copied site can be tested without a checkout.
  }
}

export function recordTimings(app, result) {
  if (!result.measurements?.length) return;
  const entry = { at: new Date().toISOString(), ...revision(app), ...result };
  const line = JSON.stringify(entry);
  if (process.env.CI) console.log('TIMINGS ' + line);
  try {
    mkdirSync(directory, { recursive: true });
    appendFileSync(new URL('timings.jsonl', directory), line + '\n');
    console.log(`Recorded ${entry.measurements.length} timing samples in tests/scratch/timings.jsonl`);
  } catch (error) {
    console.warn('Timing history unavailable:', error.message);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  recordTimings(process.argv[2], JSON.parse(readFileSync(0, 'utf8')));
}
