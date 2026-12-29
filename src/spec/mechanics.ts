import type {Generation, Move} from '@pkmn/data';
import {
  ABILITIES,
  CHAMPIONS_KNOBS,
  CONDITIONS,
  GEN6_KNOBS,
  GEN7_KNOBS,
  GEN9_KNOBS,
  ITEMS,
  type Knobs,
  type Layer,
  type Mechanics,
  type MoveTables,
  type Patch,
  type Tables,
  chained,
  strongerPoisoned,
} from '../mechanics';
import {refuse} from '../refuse';
import {MODIFIES} from '../turn/modify';
import {POWERS} from '../turn/power';
import {PERFORMED} from '../turn/statusmoves';
import {TRIES} from '../turn/try';

type Base = {readonly knobs: Knobs; readonly tables: Tables; readonly moves: MoveTables};

function base(knobs: Knobs): Base {
  return {
    knobs,
    tables: {abilities: ABILITIES, items: ITEMS, conditions: CONDITIONS},
    moves: {performed: PERFORMED, powers: POWERS, modifies: MODIFIES, tries: TRIES},
  };
}

export const GENERATIONS: {readonly [id: string]: Knobs} = {
  gen9: GEN9_KNOBS,
  gen7: GEN7_KNOBS,
  gen6: GEN6_KNOBS,
};

const {endsVolatile: _fades, ...KEEPS_ITS_FLAMES} = ABILITIES['flashfire']!;

export const LAYERS: {readonly [id: string]: Layer} = {
  champions: {
    id: 'champions',
    knobs: CHAMPIONS_KNOBS,
    abilities: {
      runaway: {frees: true},
      specialorder: {entryBoost: {spa: 1}},
      flashfire: KEEPS_ITS_FLAMES,
      stalwart: {
        reshapes: (_view, move) => ({...move, tracksTarget: move.target !== 'scripted', flags: {...move.flags, bypasssub: 1}}) as Move,
      },
      toxicboost: strongerPoisoned(0x2000),
    },
    conditions: {
      flashfire: {inherit: true, modifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === 'Fire' ? chained(0x1800) : null)},
    },
  },
};

function patched<T>(layer: string, kind: string, earlier: {readonly [id: string]: T}, patch: Patch<T> | undefined): {readonly [id: string]: T} {
  if (patch === undefined) return earlier;
  const next: {[id: string]: T} = {...earlier};
  for (const [id, entry] of Object.entries(patch)) {
    if (entry === null) {
      delete next[id];
      continue;
    }
    if (typeof entry === 'object' && 'inherit' in entry && entry.inherit === true) {
      const prior = next[id];
      if (prior === undefined) refuse(`the layer "${layer}" extends the ${kind} "${id}", which no earlier layer has`);
      const {inherit: _inherit, ...own} = entry;
      next[id] = {...prior, ...own} as T;
      continue;
    }
    next[id] = entry as T;
  }
  return next;
}

function stacked(below: Base, layer: Layer): Base {
  const moves = layer.moves ?? {};
  return {
    knobs: {...below.knobs, ...layer.knobs},
    tables: {
      abilities: patched(layer.id, 'ability', below.tables.abilities, layer.abilities),
      items: patched(layer.id, 'item', below.tables.items, layer.items),
      conditions: patched(layer.id, 'condition', below.tables.conditions, layer.conditions),
    },
    moves: {
      performed: patched(layer.id, 'move', below.moves.performed, moves.performed),
      powers: patched(layer.id, 'move', below.moves.powers, moves.powers),
      modifies: patched(layer.id, 'move', below.moves.modifies, moves.modifies),
      tries: patched(layer.id, 'move', below.moves.tries, moves.tries),
    },
  };
}

export type LayerName = string | Layer;

const RESOLVED = new Map<string, Mechanics>();

function layerOf(name: LayerName): Layer {
  if (typeof name !== 'string') return name;
  const layer = LAYERS[name];
  if (layer === undefined) refuse(`there is no mechanics layer "${name}"`);
  return layer;
}

function built(names: readonly LayerName[]): Mechanics {
  const [first, ...over] = names;
  const id = typeof first === 'string' ? first : first?.id;
  const knobs = id === undefined || typeof first !== 'string' ? undefined : GENERATIONS[id];
  if (knobs === undefined) refuse(`a ruleset starts from a generation layer, and "${id ?? ''}" is not one that is built`);
  let stack = base(knobs);
  for (const name of over) stack = stacked(stack, layerOf(name));
  return {layers: names.map(name => (typeof name === 'string' ? name : name.id)), ...stack};
}

export function layeredOver(mechanics: Mechanics, layer: Layer): Mechanics {
  return {layers: [...mechanics.layers, layer.id], ...stacked(mechanics, layer)};
}

export function mechanicsOf(names: readonly LayerName[]): Mechanics {
  if (!names.every(name => typeof name === 'string')) return built(names);
  const key = names.join('+');
  const known = RESOLVED.get(key);
  if (known !== undefined) return known;
  const resolved = built(names);
  RESOLVED.set(key, resolved);
  return resolved;
}

const CHAMPIONS_MOD = 'champions';

export function inferredLayers(gen: Generation): readonly string[] {
  const base = `gen${gen.num}`;
  if (GENERATIONS[base] === undefined) refuse(`no mechanics layer is built for generation ${gen.num} yet`);
  const modid = (gen.dex as unknown as {readonly modid?: unknown}).modid;
  return typeof modid === 'string' && modid.startsWith(CHAMPIONS_MOD) ? [base, CHAMPIONS_MOD] : [base];
}
