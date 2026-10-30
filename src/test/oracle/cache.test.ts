import {oracleScenario} from './adapt';
import {cachedEnumeration, revived, stored} from './cache';
import {enumerateTurn} from './run';
import {gen} from '../dex';
import {resolve} from '../../spec';

const scenario = oracleScenario(
  resolve({
    gen,
    p1: {team: {species: 'Dragapult'}, action: 'Tackle'},
    p2: {team: {species: 'Blissey', item: 'Sitrus Berry'}, action: 'Splash'},
  })
);

describe('the oracle cache', () => {
  it('stores a distribution and reads back exactly what the sim enumerated', () => {
    const fresh = enumerateTurn(scenario);
    expect(revived(JSON.parse(JSON.stringify(stored(fresh))))).toEqual(fresh);
  });

  it('answers a repeated scenario with the distribution a fresh enumeration gives', () => {
    const fresh = enumerateTurn(scenario);
    cachedEnumeration(scenario);
    expect(cachedEnumeration(scenario)).toEqual(fresh);
  });
});
