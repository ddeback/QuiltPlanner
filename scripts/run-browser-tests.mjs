import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { recordTimings } from '../tests/timings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_PAGE = process.argv[2] || 'tests/index.html';
const TIMEOUT_MS = Number(process.env.TEST_TIMEOUT_MS || 120_000);

const SCHEMA_FILE = path.join(ROOT, 'quilt.v2.schema.json');
const GATE_FIXTURES_DIR = path.join(ROOT, 'tests', 'gate', 'fixtures');
const GATE_REPEATS = ['straight', 'turned', 'alternate', 'onpoint', 'sashed'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.quilt': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadSchema() {
  return fs.existsSync(SCHEMA_FILE) && fs.statSync(SCHEMA_FILE).isFile() ? readJson(SCHEMA_FILE) : null;
}

function loadGateFixtures() {
  if (!fs.existsSync(GATE_FIXTURES_DIR)) return null;
  const files = {};
  for (const entry of fs.readdirSync(GATE_FIXTURES_DIR).sort()) {
    if (!entry.endsWith('.quilt')) continue;
    const full = path.join(GATE_FIXTURES_DIR, entry);
    if (!fs.statSync(full).isFile()) continue;
    files[path.basename(entry, '.quilt')] = { saved: readJson(full) };
  }
  for (const name of GATE_REPEATS) {
    const startPath = path.join(GATE_FIXTURES_DIR, 'start', `${name}.quilt`);
    const answersPath = path.join(GATE_FIXTURES_DIR, 'start', `${name}.answers.json`);
    const savedPath = path.join(GATE_FIXTURES_DIR, `${name}.quilt`);
    if (![startPath, answersPath, savedPath].every((p) => fs.existsSync(p) && fs.statSync(p).isFile())) {
      return null;
    }
    files[name] = {
      start: readJson(startPath),
      answers: readJson(answersPath),
      saved: readJson(savedPath),
    };
  }
  return files;
}

function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }
    const rel = urlPath.endsWith('/') ? `${urlPath}index.html` : urlPath;
    const full = path.resolve(rootDir, `.${rel}`);
    if ((full !== rootDir && !full.startsWith(rootDir + path.sep)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      if (rel === '/favicon.ico') {
        res.writeHead(204).end();
        return;
      }
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launchBrowser() {
  if (process.env.CHROME_PATH) {
    return chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
  }
  try {
    return await chromium.launch({ headless: true, channel: 'chrome' });
  } catch {
    return chromium.launch({ headless: true });
  }
}

const server = await startStaticServer(ROOT);
let browser;

try {
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/${TEST_PAGE.replace(/^\/+/, '')}`;
  browser = await launchBrowser();
  const page = await browser.newPage();
  const pageErrors = [];
  const missingAssets = [];

  page.on('pageerror', (err) => pageErrors.push(err.stack || err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) missingAssets.push(`${res.status()} ${res.url()}`);
  });

  const initData = { schema: loadSchema(), fixtures: loadGateFixtures() };
  await page.addInitScript(({ schema, fixtures }) => {
    if (schema) window.QUILT_SCHEMA = schema;
    if (fixtures) window.GATE_FIXTURES = fixtures;
  }, initData);

  await page.goto(url, { waitUntil: 'load', timeout: TIMEOUT_MS });
  await page.waitForFunction(() => window.__QUILT_TESTS__ && window.__QUILT_TESTS__.done === true, null, {
    timeout: TIMEOUT_MS,
  });

  const result = await page.evaluate(() => window.__QUILT_TESTS__);
  recordTimings(ROOT, { runner: 'modules', browser: browser.version(), measurements: result.measurements });
  for (const [suite, counts] of Object.entries(result.suites || {}))
    console.log(`  ${suite}  ${counts.passed} passed, ${counts.failed} failed`);
  console.log(`Browser tests: ${result.passed} passed, ${result.failed} failed`);

  for (const asset of missingAssets) console.error(`::error::HTTP error during browser tests: ${asset}`);
  for (const err of pageErrors) console.error(`::error::Uncaught browser error: ${err}`);
  for (const fail of result.failures || []) console.error(`::error::${fail}`);

  if (result.failed > 0 || result.passed === 0 || pageErrors.length > 0 || missingAssets.length > 0) {
    process.exitCode = 1;
  }
} finally {
  if (browser) await browser.close();
  server.close();
}
