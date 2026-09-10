import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';

const ROOT = resolve('build/esm');

const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*)('|")(\.\.?\/[^'"]*)\2/g;

const CANDIDATES = [
  {probe: '.js', emit: '.js', declaration: '.d.ts'},
  {probe: '/index.js', emit: '/index.js', declaration: '/index.d.ts'},
];

function specify(file, specifier) {
  if (/\.(js|mjs|cjs|json)$/.test(specifier)) return specifier;
  const base = join(dirname(file), specifier);
  const declaration = file.endsWith('.d.ts');
  for (const candidate of CANDIDATES) {
    if (existsSync(base + (declaration ? candidate.declaration : candidate.probe))) return specifier + candidate.emit;
  }
  throw new Error(`${file} imports "${specifier}", which resolves to nothing on disk`);
}

function walk(directory) {
  const found = [];
  for (const entry of readdirSync(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...walk(path));
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.d.ts')) found.push(path);
  }
  return found;
}

if (!existsSync(ROOT)) throw new Error(`${ROOT} does not exist — run the esm build first`);

let rewritten = 0;
for (const file of walk(ROOT)) {
  const before = readFileSync(file, 'utf8');
  const after = before.replace(SPECIFIER, (match, lead, quote, specifier) => {
    const specified = specify(file, specifier);
    if (specified === specifier) return match;
    rewritten++;
    return `${lead}${quote}${specified}${quote}`;
  });
  if (after !== before) writeFileSync(file, after);
}

console.log(`specified ${rewritten} relative import${rewritten === 1 ? '' : 's'} in build/esm`);
