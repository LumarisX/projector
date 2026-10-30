import {createHash} from 'node:crypto';
import {oracleScenario} from './adapt';
import {buildBattle, simSecondaries, type OracleScenario} from './scenario';
import {enumerateTurn, equals, type OracleDistribution} from './run';
import {gen} from '../dex';
import {resolve} from '../../spec';
import type {BattleSpec, PokemonSpec} from '../../spec';

const PINNED = '7514b4a7c28fe95e62603a16b2dc80cf50d396fb5b9718f5523a5d958f387782';

const TIMEOUT = 300_000;

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

function single(attacker: PokemonSpec, move: string, defender: PokemonSpec = BLISSEY): OracleScenario {
  const spec: BattleSpec = {gen, p1: {team: attacker, action: move}, p2: {team: defender, action: 'Splash'}};
  return oracleScenario(resolve(spec));
}

const SCENARIOS: {readonly [name: string]: OracleScenario} = {
  'a status secondary': single({species: 'Snorlax', ability: 'Natural Cure'}, 'Body Slam'),
  'a flinch that matters, against a slower foe': single({species: 'Dragapult', ability: 'Natural Cure'}, 'Air Slash'),
  'a stat drop that always lands': single({species: 'Dragapult', ability: 'Natural Cure'}, 'Snarl'),
  'a chance doubled by Serene Grace': single({...BLISSEY, ability: 'Serene Grace'}, 'Air Slash', {species: 'Snorlax', ability: 'Natural Cure'}),
};

function normalised(source: string): string {
  return source.replace(/\s+/g, ' ');
}

function sameOutcomes(grouped: OracleDistribution, rolled: OracleDistribution): boolean {
  if (grouped.outcomes.length !== rolled.outcomes.length) return false;
  const byKey = new Map(rolled.outcomes.map(outcome => [outcome.key, outcome.probability]));
  return grouped.outcomes.every(outcome => {
    const other = byKey.get(outcome.key);
    return other !== undefined && equals(other, outcome.probability);
  });
}

describe('the oracle draws a secondary as one chance rather than a hundred values', () => {
  it('stands in for a secondaries step the sim has not changed', () => {
    const battle = buildBattle(single(BLISSEY, 'Tackle'), 'rolled');
    expect(createHash('sha256').update(normalised(String(simSecondaries(battle)))).digest('hex')).toBe(PINNED);
  });

  for (const [name, scenario] of Object.entries(SCENARIOS)) {
    it(
      `reaches the same outcomes at the same odds for ${name}, in fewer runs`,
      () => {
        const grouped = enumerateTurn(scenario, {rolls: 'grouped', maxRuns: 400_000});
        const rolled = enumerateTurn(scenario, {rolls: 'rolled', maxRuns: 400_000});
        expect(sameOutcomes(grouped, rolled)).toBe(true);
        expect(grouped.runs).toBeLessThan(rolled.runs);
      },
      TIMEOUT
    );
  }
});
