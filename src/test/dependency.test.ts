import {readFileSync, readdirSync} from 'fs';
import {join, relative, sep} from 'path';

const SRC = join(__dirname, '..');
const ORACLE_PACKAGES = /@pkmn\/(sim|dex|mods)/;

function sources(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sources(path));
    else if (entry.name.endsWith('.ts')) found.push(path);
  }
  return found;
}

function shipped(file: string): boolean {
  if (file.endsWith('.test.ts')) return false;
  return relative(SRC, file).split(sep)[0] !== 'test';
}

describe('the sim never becomes a runtime dependency', () => {
  it('finds source files to check', () => {
    expect(sources(SRC).filter(shipped).length).toBeGreaterThan(0);
  });

  it('is imported only from tests and the oracle', () => {
    const offenders = sources(SRC)
      .filter(shipped)
      .filter(file => ORACLE_PACKAGES.test(readFileSync(file, 'utf8')))
      .map(file => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
