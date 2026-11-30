import type {ID, TypeName} from '@pkmn/data';
import {resolve, type PokemonSpec} from '../spec';
import {gen} from '../test/dex';
import {sideBuild, vitalsAt} from './battle';
import {participant} from './ids';
import {ON_LEAVING, cameIn, leftField} from './leaving';
import type {PokemonVitals} from './vitals';

const lead = participant(0, 0);

function fielded(team: PokemonSpec): {readonly vitals: PokemonVitals; readonly member: ReturnType<typeof sideBuild>['team'][number]} {
  const battle = resolve({gen, p1: {team, action: 'Splash'}, p2: {team: {species: 'Blissey'}, action: 'Splash'}});
  return {vitals: vitalsAt(battle, lead), member: sideBuild(battle, 0).team[0]!};
}

describe('what a Pokemon keeps when it leaves the field', () => {
  it('decides every field of its vitals', () => {
    const {vitals} = fielded({species: 'Dragapult', moves: ['Splash']});
    expect(Object.keys(ON_LEAVING).sort()).toEqual(Object.keys(vitals).sort());
  });

  it('drops its boosts, volatiles and turn marks but keeps its hp, item, status and pp', () => {
    const {vitals, member} = fielded({
      species: 'Dragapult',
      moves: ['Splash', 'Tackle'],
      pp: [10, 3],
      hp: 100,
      item: 'Leftovers',
      status: 'brn',
      boosts: {atk: 2, spe: -1},
      volatiles: ['flashfire'],
    });
    const left = leftField({...vitals, hurtThisTurn: true, usedItemThisTurn: true, activeTurns: 3, lastMove: 'tackle' as ID}, member);
    expect(left.boosts).toEqual({atk: 0, def: 0, spa: 0, spd: 0, spe: 0, accuracy: 0, evasion: 0});
    expect(left.volatiles).toEqual([]);
    expect([left.hurtThisTurn, left.usedItemThisTurn, left.lastMove]).toEqual([false, false, null]);
    expect(left.activeTurns).toBe(3);
    expect([left.hp, left.item?.id, left.status?.id, left.pp]).toEqual([100, 'leftovers', 'brn', [10, 3]]);
  });

  it('keeps its status as it was, toxic count and sleep turns included, since toxic counts again only on the way back in', () => {
    const toxic = fielded({species: 'Dragapult', moves: ['Splash'], status: {id: 'tox', state: {stage: 4}}});
    expect(leftField(toxic.vitals, toxic.member).status).toEqual({id: 'tox', state: {stage: 4}});
    const asleep = fielded({species: 'Dragapult', moves: ['Splash'], status: {id: 'slp', state: {time: 2, startTime: 3}}});
    expect(leftField(asleep.vitals, asleep.member).status).toEqual(asleep.vitals.status);
  });

  it('reverts a forme it took for the moment', () => {
    const {vitals, member} = fielded({species: 'Morpeko', ability: 'Hunger Switch', moves: ['Splash']});
    const hangry = {...vitals, forme: {id: 'morpekohangry' as ID, permanent: false}};
    expect(leftField(hangry, member).forme).toBeNull();
  });

  it('takes back the types and ability it was born with', () => {
    const {vitals, member} = fielded({species: 'Dragapult', ability: 'Infiltrator', moves: ['Splash']});
    const changed = {...vitals, types: ['Water'] as readonly TypeName[], ability: gen.abilities.get('Intimidate')!};
    const left = leftField(changed, member);
    expect([left.types, left.ability.id]).toEqual([['Dragon', 'Ghost'], 'infiltrator']);
  });

  it('keeps a forme it took for good', () => {
    const {vitals, member} = fielded({species: 'Palafin', ability: 'Zero to Hero', moves: ['Splash']});
    const hero = {...vitals, forme: {id: 'palafinhero' as ID, permanent: true}};
    expect(leftField(hero, member).forme).toEqual({id: 'palafinhero', permanent: true});
  });

  it('stays the type it terastallized into', () => {
    const {vitals, member} = fielded({species: 'Dragapult', moves: ['Splash'], terastallized: true, teraType: 'Fairy'});
    expect(leftField(vitals, member).types).toEqual(['Fairy']);
  });

  it('carries its ability state to the bench and starts it again only on the way back in, keeping what outlasts its time on the field', () => {
    const {vitals, member} = fielded({species: 'Dragapult', moves: ['Splash']});
    const marked = {...vitals, activeTurns: 2, abilityState: {bondTriggered: true, choiceLock: 'tackle'}};
    const benched = leftField(marked, member);
    expect(benched.abilityState).toEqual({bondTriggered: true, choiceLock: 'tackle'});
    const back = cameIn(benched, {choiceLock: ''}, ['bondTriggered']);
    expect([back.abilityState, back.activeTurns]).toEqual([{choiceLock: '', bondTriggered: true}, 0]);
  });
});
