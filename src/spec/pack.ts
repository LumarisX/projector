import type {Dex, Generation} from '@pkmn/data';
import {Stats, toID} from '@pkmn/data';
import {CONDITIONS} from '../mechanics';
import {battleFormesOf} from './formes';

type Entry = {readonly [field: string]: unknown};

type Pages = {readonly [id: string]: Entry};

export type PackedGeneration = {
  readonly num: number;
  readonly modid: string;
  readonly species: Pages;
  readonly formes: Pages;
  readonly moves: Pages;
  readonly items: Pages;
  readonly abilities: Pages;
  readonly types: Pages;
  readonly natures: Pages;
  readonly conditions: Pages;
};

const SPECIES_READ: readonly string[] = [
  'id',
  'name',
  'num',
  'types',
  'baseStats',
  'weightkg',
  'abilities',
  'nfe',
  'baseSpecies',
  'otherFormes',
  'battleOnly',
  'isMega',
  'isPrimal',
  'requiredTeraType',
  'gender',
  'tags',
];

const NEVER_READ: readonly string[] = [
  'desc',
  'shortDesc',
  'spritenum',
  'gen',
  'exists',
  'kind',
  'contestType',
  'fullname',
  'isNonstandard',
  'realMove',
  'maxMove',
  'rating',
];

const LEFT_OUT: readonly unknown[] = [undefined, null];

function page(entry: object, fields: readonly string[]): Entry {
  const kept: {[field: string]: unknown} = {};
  for (const field of fields) {
    const value = (entry as Entry)[field];
    if (typeof value !== 'function' && !LEFT_OUT.includes(value)) kept[field] = value;
  }
  return kept;
}

type Flung = {readonly name: string; readonly fling?: {readonly basePower: number}};

function readItem(item: Flung): Entry {
  const kept = read(item);
  return item.fling === undefined ? kept : {...kept, fling: {basePower: item.fling.basePower}};
}

type Bestiary = {readonly species: Pages; readonly formes: Pages};

function bestiary(gen: Generation): Bestiary {
  const species: {[id: string]: Entry} = {};
  const formes: {[id: string]: Entry} = {};
  const listed = [...gen.species];
  for (const entry of listed) species[entry.id] = page(entry, SPECIES_READ);
  for (const entry of listed) {
    const others = battleFormesOf(gen, entry);
    for (const other of others) if (species[other.id] === undefined) formes[other.id] = page(other, SPECIES_READ);
    if (others.length === 0 || entry.name !== entry.baseSpecies) continue;
    species[entry.id] = {...species[entry.id], otherFormes: [...new Set([...(entry.otherFormes ?? []), ...others.map(({name}) => name)])]};
  }
  return {species, formes};
}

function read(entry: object): Entry {
  return page(
    entry,
    Object.keys(entry).filter(field => !NEVER_READ.includes(field))
  );
}

function pages<T extends {readonly name: string}>(entries: Iterable<T>, turn: (entry: T) => Entry): Pages {
  const found: {[id: string]: Entry} = {};
  for (const entry of entries) found[toID(entry.name)] = turn(entry);
  return found;
}

function conditions(gen: Generation): Pages {
  const found: {[id: string]: Entry} = {};
  for (const id of [...Object.keys(CONDITIONS), 'stall', 'allyswitch']) {
    const condition = gen.conditions.get(id);
    if (condition !== undefined) found[id] = read(condition);
  }
  return found;
}

export function packGeneration(gen: Generation): PackedGeneration {
  return {
    num: gen.num,
    modid: String((gen.dex as unknown as {readonly modid?: unknown}).modid ?? ''),
    ...bestiary(gen),
    moves: pages(gen.moves, read),
    items: pages(gen.items as Iterable<Flung>, readItem),
    abilities: pages(gen.abilities, read),
    types: pages(gen.types, type => page(type, ['id', 'name', 'effectiveness'])),
    natures: pages(gen.natures, nature => page(nature, ['id', 'name', 'plus', 'minus'])),
    conditions: conditions(gen),
  };
}

type Shelf = {readonly get: (name: string) => unknown; readonly [Symbol.iterator]: () => Iterator<unknown>};

function shelved(entries: Pages, missing: Entry = {}, behind: Pages = {}): Shelf {
  const opened = new Map<string, Entry>();
  const open = (id: string): Entry | undefined => {
    const found = opened.get(id);
    if (found !== undefined) return found;
    const packed = [entries, behind].find(pages => Object.prototype.hasOwnProperty.call(pages, id))?.[id];
    if (packed === undefined) return undefined;
    const entry = {...missing, ...packed};
    opened.set(id, entry);
    return entry;
  };
  return {
    get: name => open(name === '???' ? name : toID(name)),
    *[Symbol.iterator]() {
      for (const id of Object.keys(entries)) yield open(id);
    },
  };
}

export function unpackGeneration(packed: PackedGeneration): Generation {
  const dex = {gen: packed.num, modid: packed.modid} as unknown as Dex;
  return {
    num: packed.num,
    dex,
    stats: new Stats(dex),
    species: shelved(packed.species, {}, packed.formes),
    moves: shelved(packed.moves, {basePower: 0, priority: 0, flags: {}}),
    items: shelved(packed.items),
    abilities: shelved(packed.abilities, {flags: {}}),
    types: shelved(packed.types),
    natures: shelved(packed.natures),
    conditions: shelved(packed.conditions),
  } as unknown as Generation;
}
