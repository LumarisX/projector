import {ONE, compare, probabilityWhere, toNumber} from '../probability';
import type {BattleSpec, PokemonSpec, TurnSpec} from '../spec';
import {ppLeft, resolve} from '../spec';
import type {ResolvedBattle} from '../state';
import {participant} from '../state';
import {championsGen as gen} from '../test/champions';
import {fallen, over, projectLine} from './line';

const STARAPTOR = participant(1, 0);

const KLEFKI: PokemonSpec = {
  species: 'Klefki',
  ability: 'Prankster',
  item: 'Leftovers',
  nature: 'Bold',
  evs: {hp: 29, def: 29, spa: 8},
  moves: ['Iron Defense', 'Draining Kiss', 'Calm Mind'],
};

const RAPTOR: PokemonSpec = {species: 'Staraptor', ability: 'Reckless', item: 'Staraptite', nature: 'Adamant', evs: {atk: 32, spe: 32}, moves: ['Close Combat', 'Brave Bird']};

const STALL: BattleSpec = {gen, p1: {team: KLEFKI, action: 'Iron Defense'}, p2: {team: RAPTOR, action: {move: 'Close Combat', mega: true}}};

function walling(state: ResolvedBattle): TurnSpec {
  return {p1: state.vitals.turn <= 3 ? 'Iron Defense' : 'Draining Kiss', p2: ppLeft(state, STARAPTOR, 'Close Combat') > 0 ? 'Close Combat' : 'Brave Bird'};
}

describe('a line of turns', () => {
  it('carries an ended outcome forward, so the chance a line has ended never falls', () => {
    const line = projectLine(resolve(STALL), walling, 6);
    const ended = line.map(turn => probabilityWhere(turn, over));
    for (let turn = 1; turn < ended.length; turn++) expect(compare(ended[turn]!, ended[turn - 1]!)).toBeGreaterThanOrEqual(0);
  });

  it('stops early once every outcome has ended', () => {
    const swept: BattleSpec = {gen, p1: {team: {...KLEFKI, hp: 1}, action: 'Draining Kiss'}, p2: {team: RAPTOR, action: {move: 'Close Combat', mega: true}}};
    const line = projectLine(resolve(swept), walling, 5);
    expect(line).toHaveLength(1);
    expect(probabilityWhere(line[0]!, state => fallen(state, 0))).toEqual(ONE);
  });

  it('runs a move dry and refuses the turn that chooses it again', () => {
    const spamming = (state: ResolvedBattle): TurnSpec => ({...walling(state), p2: 'Close Combat'});
    expect(() => projectLine(resolve(STALL), spamming, 12)).toThrow(/"Close Combat" has no pp left/);
  });

  it('answers who wins once Close Combat runs out', () => {
    const line = projectLine(resolve(STALL), walling, 30);
    const last = line[line.length - 1]!;
    expect(probabilityWhere(last, over)).toEqual(ONE);
    expect(toNumber(probabilityWhere(last, state => fallen(state, 1) && !fallen(state, 0)))).toBeGreaterThan(0.5);
  });

  it('refuses a turn count that is not a whole number of turns', () => {
    expect(() => projectLine(resolve(STALL), walling, 0)).toThrow(/whole number of turns/);
  });
});
