import type {BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const DRAGAPULT: PokemonSpec = {species: 'Dragapult', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat'};

const BOUNCER: PokemonSpec = {...BLISSEY, ability: 'Magic Bounce'};

function knows(pokemon: PokemonSpec, ...moves: readonly string[]): PokemonSpec {
  return {...pokemon, moves};
}

function singles(p1: PokemonSpec, p1Action: string, p2: PokemonSpec, p2Action = 'Splash'): BattleSpec {
  return {gen, p1: {team: p1, action: p1Action}, p2: {team: p2, action: p2Action}};
}

const CASES: {readonly [name: string]: BattleSpec} = {
  'ripen doubles a sitrus berry': singles(knows(GARCHOMP, 'Dragon Claw'), 'Dragon Claw', {...SNORLAX, ability: 'Ripen', item: 'Sitrus Berry', hp: 300}),
  'ripen doubles a resist berry': singles(knows(DRAGAPULT, 'Flamethrower'), 'Flamethrower', {species: 'Registeel', ability: 'Ripen', item: 'Occa Berry'}),
  'magic bounce sends toxic back': singles(knows(DRAGAPULT, 'Toxic'), 'Toxic', BOUNCER),
  'magic bounce sends taunt back': singles(knows(DRAGAPULT, 'Taunt'), 'Taunt', BOUNCER),
  'magic bounce sends growl back': singles(knows(DRAGAPULT, 'Growl'), 'Growl', BOUNCER),
  'mold breaker toxic lands through magic bounce': singles(knows({...DRAGAPULT, ability: 'Mold Breaker'}, 'Toxic'), 'Toxic', BOUNCER),
  'protect stops the move before magic bounce can': singles(knows(DRAGAPULT, 'Toxic'), 'Toxic', knows(BOUNCER, 'Protect'), 'Protect'),
  'a bounced spore cannot put a grass user to sleep': singles(knows({species: 'Venusaur', ability: 'Overgrow'}, 'Spore'), 'Spore', BOUNCER),
  'two magic bounces bounce only once': singles(knows({...DRAGAPULT, ability: 'Magic Bounce'}, 'Toxic'), 'Toxic', BOUNCER),
  'magic bounce leaves a self move alone': singles(knows(DRAGAPULT, 'Swords Dance'), 'Swords Dance', BOUNCER),
};

describe('ripen and magic bounce answer the way the sim does', () => {
  for (const [name, spec] of Object.entries(CASES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('magic bounce refuses what it cannot follow', () => {
  it('refuses a hazard bounced back onto its user side', () => {
    expect(() => projectTurn(resolve(singles(knows(DRAGAPULT, 'Stealth Rock'), 'Stealth Rock', BOUNCER)))).toThrow(/onto its user's side/);
  });

  it('refuses a choice item locking the holder into the bounced move', () => {
    expect(() => projectTurn(resolve(singles(knows(DRAGAPULT, 'Toxic'), 'Toxic', {...BOUNCER, item: 'Choice Scarf'})))).toThrow(/choice item locks/);
  });
});
