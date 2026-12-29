import type {Generation, Specie, StatID} from '@pkmn/data';
import {toID} from '@pkmn/data';
import {known, refuse} from '../refuse';
import type {Tables} from '../mechanics';
import type {PokemonSpec} from './types';

type Forme = {
  readonly battleOnly?: string | readonly string[];
  readonly requiredTeraType?: string;
  readonly isMega?: boolean;
  readonly isPrimal?: boolean;
};

type Raw = {readonly species?: {readonly get: (name: string) => (Specie & {readonly exists?: boolean}) | undefined}};

function details(species: Specie): Forme {
  return species as unknown as Forme;
}

export function speciesNamed(gen: Generation, name: string): Specie | undefined {
  const listed = gen.species.get(name);
  if (listed !== undefined) return listed;
  const raw = (gen.dex as unknown as Raw).species?.get(name);
  if (raw === undefined || raw.exists === false) return undefined;
  const {battleOnly} = details(raw);
  const from = typeof battleOnly === 'string' ? [battleOnly] : (battleOnly ?? []);
  return from.some(home => gen.species.get(home) !== undefined) ? raw : undefined;
}

function onlyFrom(battleOnly: string | readonly string[] | undefined, name: string): boolean {
  return battleOnly === name || (Array.isArray(battleOnly) && battleOnly.includes(name));
}

function formesOf(gen: Generation, root: Specie): readonly string[] {
  const raw = (gen.dex as unknown as Raw).species?.get(root.name)?.otherFormes ?? [];
  return [...new Set([...(root.otherFormes ?? []), ...raw])];
}

export function battleFormesOf(gen: Generation, species: Specie): readonly Specie[] {
  const {battleOnly} = details(species);
  const base = typeof battleOnly === 'string' ? (speciesNamed(gen, battleOnly) ?? species) : species;
  const root = speciesNamed(gen, base.baseSpecies) ?? base;
  const found: Specie[] = base === species ? [] : [base];
  for (const name of formesOf(gen, root)) {
    const other = speciesNamed(gen, name);
    if (other === undefined || other.id === species.id || details(other).isMega === true || details(other).isPrimal === true) continue;
    if (onlyFrom(details(other).battleOnly, base.name)) found.push(other);
  }
  return found;
}

const TERAPAGOS = 'terapagos';

const TERASTAL = 'terapagosterastal';

const TERA_SHIFT = 'terashift';

const STELLAR = 'Stellar';

const PRIMAL: {readonly [orb: string]: string} = {blueorb: 'Kyogre', redorb: 'Groudon'};

const SETTLED_BY_AN_ABILITY: readonly string[] = ['shieldsdown', 'schooling', 'zenmode', 'forecast'];

function statedAlike(spec: PokemonSpec, from: Specie, to: Specie): void {
  const stated = Object.keys(spec.stats ?? {}) as StatID[];
  if (stated.some(stat => from.baseStats[stat] !== to.baseStats[stat])) {
    refuse(`${from.name} is ${to.name} by now, which has other stats than the ones stated; give its EVs and nature instead`);
  }
}

function become(spec: PokemonSpec, from: Specie, to: Specie, change: Partial<PokemonSpec>): PokemonSpec {
  statedAlike(spec, from, to);
  return {...spec, species: to.name, ability: to.abilities['0'], ...change};
}

function terastallizedInto(spec: PokemonSpec, from: Specie, to: Specie, tables: Tables): PokemonSpec {
  const type = known(details(to).requiredTeraType, `tera type of ${to.name}`);
  if (spec.teraType !== undefined && toID(spec.teraType) !== toID(type)) refuse(`${from.name} can only terastallize into ${type}`);
  const boosts = tables.abilities[toID(to.abilities['0'])]?.embodies?.boosts;
  if (boosts === undefined) return become(spec, from, to, {teraType: type});
  const raised = Object.fromEntries(
    Object.entries(boosts).map(([stat, stages]) => [stat, Math.min(6, (spec.boosts?.[stat as keyof typeof boosts] ?? 0) + stages)])
  );
  return become(spec, from, to, {teraType: type, abilityState: {embodied: true}, boosts: {...spec.boosts, ...raised}});
}

export type Settled = {readonly spec: PokemonSpec; readonly named: Specie | null};

export function settledSpec(gen: Generation, spec: PokemonSpec, tables: Tables): Settled {
  const species = known(speciesNamed(gen, spec.species), `species "${spec.species}"`);
  if (species.id === TERAPAGOS || species.id === TERASTAL) {
    if (spec.terastallized === true) {
      const stellar = known(speciesNamed(gen, 'Terapagos-Stellar'), 'species "Terapagos-Stellar"');
      return {spec: terastallizedInto({...spec, teraType: spec.teraType ?? STELLAR}, species, stellar, tables), named: null};
    }
    if (species.id === TERAPAGOS && (spec.ability === undefined || toID(spec.ability) === TERA_SHIFT)) {
      return {spec: become(spec, species, known(speciesNamed(gen, 'Terapagos-Terastal'), 'species "Terapagos-Terastal"'), {}), named: null};
    }
    return {spec, named: null};
  }
  if (spec.item !== undefined && PRIMAL[toID(spec.item)] === species.name) {
    const primal = speciesNamed(gen, `${species.name}-Primal`);
    if (primal !== undefined) return {spec: become(spec, species, primal, {}), named: null};
  }
  if (spec.terastallized === true && details(species).battleOnly === undefined) {
    const forme = battleFormesOf(gen, species).find(other => details(other).requiredTeraType !== undefined);
    if (forme !== undefined) return {spec: terastallizedInto(spec, species, forme, tables), named: null};
  }
  const {battleOnly} = details(species);
  if (typeof battleOnly !== 'string') return {spec, named: null};
  if (!SETTLED_BY_AN_ABILITY.includes(toID(spec.ability ?? species.abilities['0']))) return {spec, named: null};
  const home = known(speciesNamed(gen, battleOnly), `species "${battleOnly}"`);
  statedAlike(spec, species, home);
  return {spec: {...spec, species: home.name, ability: spec.ability ?? species.abilities['0']}, named: species};
}
