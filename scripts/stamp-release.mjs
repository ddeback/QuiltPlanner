// Stamp the staged Pages site. The worker carries the expected bytes for this
// exact build, so it never trusts a manifest from a different deployment.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [site, stamp, label] = process.argv.slice(2);
if (!site || !/^[a-f0-9]{8}$/.test(stamp) || !/^\d+\.\d+\.\d+ · \d{1,2} [A-Za-z]{3} \d{4}$/.test(label)) {
  throw new Error('Usage: node scripts/stamp-release.mjs SITE COMMIT8 "VERSION · D Mon YYYY"');
}

const page = join(site, 'index.html'), worker = join(site, 'sw.js');
const release = 'name="release" content="' + label + '"';
const html = readFileSync(page, 'utf8')
  .replaceAll('?v=dev', '?v=' + stamp)
  .replace('name="release" content="dev"', release);
const source = readFileSync(worker, 'utf8');
const marker = 'const INTEGRITY = null;';
if (!html.includes(release) || !html.includes('?v=' + stamp) ||
    !source.includes('quilt-planner-dev') || !source.includes(marker)) {
  throw new Error('Release markers missing in the staged site.');
}

const hashes = {};
for (const dir of ['js', 'css']) {
  for (const file of readdirSync(join(site, dir)).sort()) {
    if (!/\.(js|css)$/.test(file)) continue;
    const bytes = readFileSync(join(site, dir, file));
    hashes[dir + '/' + file] = 'sha384-' + createHash('sha384').update(bytes).digest('base64');
  }
}
writeFileSync(page, html);
writeFileSync(worker, source.replace('quilt-planner-dev', 'quilt-planner-' + stamp)
  .replace(marker, 'const INTEGRITY = ' + JSON.stringify(hashes, null, 2) + ';'));
