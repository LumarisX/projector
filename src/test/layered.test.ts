import type {Data, Generation} from '@pkmn/data';
import {Generations} from '@pkmn/data';
import {Dex as SimDex} from '@pkmn/sim';
import {chained, declaredHooks, type Layer} from '../mechanics';
import {mechanicsOf, resolve, type BattleSpec, type LayerName} from '../spec';
import {entryFor, hooksClaimedBy, tablesIn, unsupportedAbilities} from './census';
import {turnDifference} from './comparison';
import {modded} from './mods';

const TIMEOUT = 300_000;

const ADDED_MOD = 'projectorlayeradded';

const EXTENDED_MOD = 'projectorlayerextended';

const REPLACED_MOD = 'projectorlayerreplaced';

const HALVING_HIDE = 'Halving Hide';

const HALVING_ID = 'halvinghide';

type SimContext = {readonly chainModify: (by: number) => number};

function admitting(id: string): (data: Data) => boolean {
  return data => (data.kind === 'Ability' && data.id === id) || Generations.DEFAULT_EXISTS(data);
}

const addedGen: Generation = modded(
  ADDED_MOD,
  {
    Abilities: {
      [HALVING_ID]: {
        num: -2,
        name: HALVING_HIDE,
        rating: 0,
        flags: {},
        onSourceModifyDamage(this: SimContext) {
          return this.chainModify(0.5);
        },
      },
    },
    Scripts: {gen: 9, inherit: 'gen9'},
  },
  admitting(HALVING_ID)
);

const extendedGen: Generation = modded(EXTENDED_MOD, {
  Abilities: {
    roughskin: {
      inherit: true,
      onModifySpe(this: SimContext) {
        return this.chainModify(2);
      },
    },
  },
  Scripts: {gen: 9, inherit: 'gen9'},
});

const replacedGen: Generation = modded(REPLACED_MOD, {
  Abilities: {
    roughskin: {
      num: 24,
      name: 'Rough Skin',
      rating: 0,
      flags: {},
      onModifySpe(this: SimContext) {
        return this.chainModify(2);
      },
    },
  },
  Scripts: {gen: 9, inherit: 'gen9'},
});

const HALF = 0x800;

const DOUBLE = 0x2000;

const ADDS: Layer = {id: 'adds', abilities: {[HALVING_ID]: {foeModifyDamage: () => chained(HALF)}}};

const ADDS_WRONGLY: Layer = {id: 'addswrongly', abilities: {[HALVING_ID]: {foeModifyDamage: () => chained(0xc00)}}};

const EXTENDS: Layer = {id: 'extends', abilities: {roughskin: {inherit: true, speed: () => chained(DOUBLE)}}};

const REPLACES: Layer = {id: 'replaces', abilities: {roughskin: {speed: () => chained(DOUBLE)}}};

const REMOVES: Layer = {id: 'removes', abilities: {roughskin: null}};

function hidden(gen: Generation, mechanics?: readonly LayerName[]): BattleSpec {
  return {
    gen,
    ...(mechanics === undefined ? {} : {mechanics}),
    p1: {team: {species: 'Garchomp', ability: 'Rough Skin'}, action: 'Earthquake'},
    p2: {team: {species: 'Snorlax', ability: HALVING_HIDE}, action: 'Calm Mind'},
  };
}

function outsped(gen: Generation, mechanics: readonly LayerName[]): BattleSpec {
  return {
    gen,
    mechanics,
    p1: {team: {species: 'Garchomp', ability: 'Rough Skin'}, action: 'Dragon Claw'},
    p2: {team: {species: 'Weavile', ability: 'Pressure', hp: 40}, action: 'Night Slash'},
  };
}

function struck(gen: Generation, mechanics: readonly LayerName[]): BattleSpec {
  return {
    gen,
    mechanics,
    p1: {team: {species: 'Garchomp', ability: 'Rough Skin'}, action: 'Swords Dance'},
    p2: {team: {species: 'Weavile', ability: 'Pressure'}, action: 'Night Slash'},
  };
}

describe('a layer adds, extends or removes a table entry, and the battle answers through its own stack', () => {
  it('answers a new ability only on a stack whose layer adds it', () => {
    expect(() => resolve(hidden(addedGen))).not.toThrow();
    expect(() => turnDifference(hidden(addedGen))).toThrow(/the ability "halvinghide" is not supported/);
    expect(turnDifference(hidden(addedGen, ['gen9', ADDS]), ADDED_MOD)).toBeNull();
  }, TIMEOUT);

  it('would notice a layer that added the ability with the wrong effect', () => {
    expect(turnDifference(hidden(addedGen, ['gen9', ADDS_WRONGLY]), ADDED_MOD)).not.toBeNull();
  }, TIMEOUT);

  it('extends an entry with inherit, keeping what the earlier layer gave it', () => {
    expect(turnDifference(outsped(extendedGen, ['gen9', EXTENDS]), EXTENDED_MOD)).toBeNull();
    expect(turnDifference(struck(extendedGen, ['gen9', EXTENDS]), EXTENDED_MOD)).toBeNull();
  }, TIMEOUT);

  it('would notice the extension missing, or the earlier entry dropped', () => {
    expect(turnDifference(outsped(extendedGen, ['gen9']), EXTENDED_MOD)).not.toBeNull();
    expect(turnDifference(struck(extendedGen, ['gen9', REPLACES]), EXTENDED_MOD)).not.toBeNull();
  }, TIMEOUT);

  it('replaces an entry whole without inherit', () => {
    expect(turnDifference(struck(replacedGen, ['gen9', REPLACES]), REPLACED_MOD)).toBeNull();
    expect(turnDifference(struck(replacedGen, ['gen9', REMOVES, REPLACES]), REPLACED_MOD)).toBeNull();
    expect(turnDifference(struck(replacedGen, ['gen9', EXTENDS]), REPLACED_MOD)).not.toBeNull();
  }, TIMEOUT);

  it('removes an entry with null, so it refuses again', () => {
    expect(() => turnDifference(struck(extendedGen, ['gen9', REMOVES]))).toThrow(/the ability "roughskin" is not supported/);
    expect(mechanicsOf(['gen9', REMOVES]).tables.abilities['roughskin']).toBeUndefined();
    expect(mechanicsOf(['gen9']).tables.abilities['roughskin']?.damagingHit).toBeDefined();
  });

  it('refuses to extend an entry no earlier layer has', () => {
    expect(() => mechanicsOf(['gen9', REMOVES, EXTENDS])).toThrow(/the layer "extends" extends the ability "roughskin", which no earlier layer has/);
  });

  it('keeps the base tables untouched by a layer', () => {
    mechanicsOf(['gen9', REMOVES, ADDS]);
    expect(mechanicsOf(['gen9']).tables.abilities['roughskin']).toBeDefined();
    expect(mechanicsOf(['gen9']).tables.abilities[HALVING_ID]).toBeUndefined();
  });

  it('declares for an added entry the hooks the census finds in the mod handler', () => {
    const stack = {name: 'adds', layers: ['gen9', ADDS], sim: SimDex.mod(ADDED_MOD)};
    const added = tablesIn(stack).find(({kind}) => kind === 'ability')!.table[HALVING_ID]!;
    expect(declaredHooks(added)).toEqual(hooksClaimedBy(entryFor('ability', HALVING_ID, stack)!));
    expect(unsupportedAbilities(stack).some(gap => gap.id === HALVING_ID)).toBe(false);
    expect(unsupportedAbilities({...stack, layers: ['gen9']}).some(gap => gap.id === HALVING_ID)).toBe(true);
  });

  it('patches the move tables the same way', () => {
    const stack = mechanicsOf(['gen9', {id: 'unpowered', moves: {powers: {acrobatics: null}}}]);
    expect(stack.moves.powers['acrobatics']).toBeUndefined();
    expect(mechanicsOf(['gen9']).moves.powers['acrobatics']).toBeDefined();
    expect(stack.layers).toEqual(['gen9', 'unpowered']);
  });
});
