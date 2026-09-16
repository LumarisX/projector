import {Dex as SimDex} from '@pkmn/sim';
import {gen} from '../test/dex';
import {resolve} from '../spec';
import type {BattleSpec, PokemonSpec} from '../spec';
import {participant} from '../state';
import {CARRIED_TO_TARGET, EFFECT_FIELDS} from './conditions';
import {executeMove} from './execute';

const sim = SimDex.forGen(9);

const ATTACKER = participant(0, 0);

const REFUSED_ELSEWHERE: readonly string[] = [
  'sideCondition',
  'pseudoWeather',
  'terrain',
  'weather',
  'heal',
  'selfSwitch',
  'selfBoost',
  'selfdestruct',
  'self',
  'damage',
  'ohko',
  'breaksProtect',
  'thawsTarget',
];

const MODELLED_FIELDS: readonly string[] = ['recoil', 'drain', 'secondary', 'secondaries'];

function spec(move: string, defender: PokemonSpec = {species: 'Blissey'}): BattleSpec {
  return {
    gen,
    p1: {team: {species: 'Dragapult', level: 50}, action: move},
    p2: {team: {level: 50, ...defender}, action: 'Splash'},
  };
}

function run(move: string, defender?: PokemonSpec): void {
  executeMove(resolve(spec(move, defender)), ATTACKER);
}

describe('a damaging move cannot quietly drop what it does to its target', () => {
  it('refuses the trapping moves that were answered with the trap missing', () => {
    for (const move of ['Bind', 'Fire Spin', 'Infestation', 'Magma Storm', 'Sand Tomb', 'Thunder Cage', 'Whirlpool', 'Wrap']) {
      expect(() => run(move)).toThrow(/also applies "volatileStatus"/);
    }
  });

  it('refuses a move that grounds what it hits', () => {
    expect(() => run('Smack Down')).toThrow(/also applies "volatileStatus"/);
  });

  it('refuses a move that drags its target out', () => {
    expect(() => run('Dragon Tail')).toThrow(/also applies "forceSwitch"/);
    expect(() => run('Circle Throw')).toThrow(/also applies "forceSwitch"/);
  });

  it('refuses a thaw only when there is something to thaw', () => {
    expect(() => run('Scald')).not.toThrow();
    expect(() => run('Scald', {species: 'Blissey', status: 'frz'})).toThrow(/also applies "thawsTarget"/);
  });

  it('refuses breaking a protection only when one is up', () => {
    expect(() => run('Feint')).not.toThrow();
    expect(() => run('Feint', {species: 'Blissey', volatiles: ['protect']})).toThrow(/also applies "breaksProtect"/);
  });

  it('leaves an ordinary damaging move alone', () => {
    expect(() => run('Earthquake')).not.toThrow();
    expect(() => run('Body Slam')).not.toThrow();
  });

  it('accounts for every effect field, so a new one is a decision rather than a silent drop', () => {
    const accounted = [...CARRIED_TO_TARGET, ...REFUSED_ELSEWHERE, ...MODELLED_FIELDS].sort();
    expect([...EFFECT_FIELDS].sort()).toEqual(accounted);
  });

  it('names every gen 9 move that carries one of those fields, from the dex rather than memory', () => {
    const scanned = sim.moves
      .all()
      .filter(move => gen.moves.get(move.id) !== undefined)
      .filter(move => move.category !== 'Status')
      .filter(move => CARRIED_TO_TARGET.some(field => (move as unknown as {[key: string]: unknown})[field] !== undefined))
      .map(move => move.id)
      .sort();
    expect(scanned).toEqual([
      'bind',
      'circlethrow',
      'dragontail',
      'firespin',
      'infestation',
      'magmastorm',
      'sandtomb',
      'smackdown',
      'thundercage',
      'whirlpool',
      'wrap',
    ]);
  });
});
