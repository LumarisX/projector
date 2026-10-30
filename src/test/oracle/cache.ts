import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {toID} from '@pkmn/sim';
import {enumerateTurn, type EnumerateOptions, type OracleDistribution, type OracleOutcome} from './run';
import type {OracleScenario} from './scenario';
import {stableStringify} from './snapshot';

const ROOT = join(__dirname, '..', '..', '..');

const DIRECTORY = join(ROOT, '.oracle-cache');

const SOURCES = [join('src', 'test', 'oracle'), join('src', 'probability')];

const PACKAGES = ['data', 'dex', 'mods', 'sim'];

const OFF = process.env['PROJECTOR_ORACLE_CACHE'] === 'off';

const mods = new Map<string, string>();

function digest(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function fingerprint(value: unknown, ancestors: Set<object> = new Set()): string {
  if (typeof value === 'function') return `fn:${value.toString()}`;
  if (typeof value === 'bigint') return `big:${value}`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (ancestors.has(value)) return 'cycle';
  ancestors.add(value);
  const printed = Array.isArray(value)
    ? `[${value.map(entry => fingerprint(entry, ancestors)).join(',')}]`
    : `{${Object.keys(value)
        .sort()
        .map(key => `${JSON.stringify(key)}:${fingerprint((value as {readonly [key: string]: unknown})[key], ancestors)}`)
        .join(',')}}`;
  ancestors.delete(value);
  return printed;
}

export function registerMod(id: string, data: object): void {
  mods.set(toID(id), digest(fingerprint(data)));
}

function sourceFiles(directory: string): readonly string[] {
  return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

let salt: string | null = null;

function saltOf(): string {
  if (salt !== null) return salt;
  const parts: string[] = [];
  for (const source of SOURCES) {
    for (const file of [...sourceFiles(join(ROOT, source))].sort()) parts.push(`${relative(ROOT, file)}:${digest(readFileSync(file, 'utf8'))}`);
  }
  for (const name of PACKAGES) {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'node_modules', '@pkmn', name, 'package.json'), 'utf8')) as {readonly version: string};
    parts.push(`@pkmn/${name}:${manifest.version}`);
  }
  salt = digest(parts.join('\n'));
  return salt;
}

function keyOf(scenario: OracleScenario, options: EnumerateOptions): string | null {
  if (OFF) return null;
  const mod = scenario.mod === undefined ? 'none' : mods.get(toID(scenario.mod));
  if (mod === undefined) return null;
  return digest(`${saltOf()}\n${mod}\n${stableStringify({scenario, options})}`);
}

type StoredOutcome = Omit<OracleOutcome, 'probability'> & {readonly numerator: string; readonly denominator: string};

type Stored = Omit<OracleDistribution, 'outcomes'> & {readonly outcomes: readonly StoredOutcome[]};

export function stored(distribution: OracleDistribution): Stored {
  return {
    ...distribution,
    outcomes: distribution.outcomes.map(({probability, ...outcome}) => ({
      ...outcome,
      numerator: probability.numerator.toString(),
      denominator: probability.denominator.toString(),
    })),
  };
}

export function revived(saved: Stored): OracleDistribution {
  return {
    ...saved,
    outcomes: saved.outcomes.map(({numerator, denominator, ...outcome}) => ({
      ...outcome,
      probability: {numerator: BigInt(numerator), denominator: BigInt(denominator)},
    })),
  };
}

function read(file: string): OracleDistribution | null {
  if (!existsSync(file)) return null;
  try {
    return revived(JSON.parse(readFileSync(file, 'utf8')) as Stored);
  } catch {
    return null;
  }
}

function write(file: string, distribution: OracleDistribution): void {
  mkdirSync(DIRECTORY, {recursive: true});
  const pending = `${file}.${process.pid}`;
  writeFileSync(pending, JSON.stringify(stored(distribution)));
  renameSync(pending, file);
}

export function cachedEnumeration(scenario: OracleScenario, options: EnumerateOptions = {}): OracleDistribution {
  const key = keyOf(scenario, options);
  if (key === null) return enumerateTurn(scenario, options);
  const file = join(DIRECTORY, `${key}.json`);
  const hit = read(file);
  if (hit !== null) return hit;
  const distribution = enumerateTurn(scenario, options);
  write(file, distribution);
  return distribution;
}
