// The page can load before its worker takes control. Give both the expected
// bytes for this exact build, including dependencies of the entry module.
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
const map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
const stylesheet = 'css/styles.css';
const link = `<link rel="stylesheet" href="${stylesheet}?v=${stamp}">`;
if (!map || !html.includes(link) || !hashes[stylesheet]) {
  throw new Error('Missing release import map or stylesheet.');
}
const { imports } = JSON.parse(map[1]);
const integrity = {};
for (const [path, hash] of Object.entries(hashes)) {
  if (!path.endsWith('.js')) continue;
  const url = `./${path}?v=${stamp}`;
  if (imports['./' + path] !== url) throw new Error('Missing release mapping for ' + path);
  integrity[url] = hash;
}
if (!imports['./js/app.js'] || Object.keys(imports).length !== Object.keys(integrity).length) {
  throw new Error('The release import map does not match the staged scripts.');
}
const stamped = html
  .replace(map[1], '\n' + JSON.stringify({ imports, integrity }, null, 2) + '\n')
  .replace(link, `<link rel="stylesheet" href="${stylesheet}?v=${stamp}" integrity="${hashes[stylesheet]}">`);
writeFileSync(page, stamped);
writeFileSync(worker, source.replace('quilt-planner-dev', 'quilt-planner-' + stamp)
  .replace(marker, 'const INTEGRITY = ' + JSON.stringify(hashes, null, 2) + ';'));
