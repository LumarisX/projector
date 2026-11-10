import {resolve} from '../spec';
import type {ActionSpec, BattleSpec, PokemonSpec} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const GARCHOMP: PokemonSpec = {species: 'Garchomp', ability: 'Natural Cure'};

const ARCANINE: PokemonSpec = {species: 'Arcanine', ability: 'Natural Cure'};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure'};

const REGISTEEL: PokemonSpec = {species: 'Registeel', ability: 'Clear Body'};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Natural Cure'};

const RILLABOOM: PokemonSpec = {species: 'Rillaboom', ability: 'Natural Cure'};

const ORANGURU: PokemonSpec = {species: 'Oranguru', ability: 'Symbiosis'};

type Pair = readonly [PokemonSpec, PokemonSpec];

type Actions = readonly [ActionSpec | string, ActionSpec | string];

function pairs(p1: Pair, p1Actions: Actions, p2: Pair, p2Actions: Actions): BattleSpec {
  return {
    gen,
    gameType: 'doubles',
    p1: {team: [...p1], active: [0, 1], action: [...p1Actions]},
    p2: {team: [...p2], active: [0, 1], action: [...p2Actions]},
  };
}

function at(move: string, side: 0 | 1, position: number): ActionSpec {
  return {move, target: {side, position}};
}

const OURS: Pair = [GARCHOMP, ARCANINE];

const THEIRS: Pair = [BLISSEY, REGISTEEL];

const FRIEND_GUARD: Pair = [{...BLISSEY, ability: 'Friend Guard'}, REGISTEEL];

const PASTEL_VEIL: Pair = [{...BLISSEY, ability: 'Pastel Veil'}, SNORLAX];

const GUARDS: {readonly [name: string]: BattleSpec} = {
  'wide guard stops a spread move into both foes': pairs(OURS, ['Hyper Voice', 'Splash'], THEIRS, ['Wide Guard', 'Splash']),
  'wide guard lets a single-target move through': pairs(OURS, [at('Dragon Claw', 1, 1), 'Splash'], THEIRS, ['Wide Guard', 'Splash']),
  'wide guard keeps an earthquake off its own user\'s side': pairs(OURS, ['Earthquake', 'Wide Guard'], THEIRS, ['Splash', 'Splash']),
  'wide guard raises a stall counter protect left behind': pairs(
    OURS,
    ['Hyper Voice', 'Splash'],
    [{...BLISSEY, volatiles: [{id: 'stall', state: {counter: 3}}]}, REGISTEEL],
    ['Wide Guard', 'Splash']
  ),
  'wide guard fails with nothing left to act': pairs(OURS, ['Protect', 'Protect'], THEIRS, ['Wide Guard', 'Protect']),
  'quick guard stops a priority move': pairs(OURS, ['Splash', at('Extreme Speed', 1, 1)], THEIRS, ['Quick Guard', 'Splash']),
};

const ALLIES: {readonly [name: string]: BattleSpec} = {
  'friend guard softens a hit on its partner': pairs(OURS, [at('Dragon Claw', 1, 1), 'Splash'], FRIEND_GUARD, ['Splash', 'Splash']),
  'friend guard leaves a hit on its holder whole': pairs(OURS, [at('Dragon Claw', 1, 0), 'Splash'], FRIEND_GUARD, ['Splash', 'Splash']),
  'mold breaker passes friend guard': pairs(
    [{...GARCHOMP, ability: 'Mold Breaker'}, ARCANINE],
    [at('Dragon Claw', 1, 1), 'Splash'],
    FRIEND_GUARD,
    ['Splash', 'Splash']
  ),
  'victory star sharpens its partner\'s move': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Victory Star'}],
    [at('Stone Edge', 1, 1), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'battery raises its partner\'s special move': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Battery'}],
    [at('Dragon Pulse', 1, 1), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'battery leaves its partner\'s physical move alone': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Battery'}],
    [at('Dragon Claw', 1, 1), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'power spot raises its partner\'s move': pairs([GARCHOMP, {...ARCANINE, ability: 'Power Spot'}], [at('Dragon Claw', 1, 1), 'Splash'], THEIRS, ['Splash', 'Splash']),
  'steely spirit raises its partner\'s steel move': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Steely Spirit'}],
    [at('Iron Head', 1, 0), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'sweet veil keeps sleep off its partner': pairs(OURS, [at('Spore', 1, 1), 'Splash'], [{...BLISSEY, ability: 'Sweet Veil'}, REGISTEEL], ['Splash', 'Splash']),
  'aroma veil keeps taunt off its partner': pairs(OURS, [at('Taunt', 1, 1), 'Splash'], [{...BLISSEY, ability: 'Aroma Veil'}, REGISTEEL], ['Splash', 'Splash']),
  'flower veil keeps a stat drop off its Grass partner': pairs(OURS, ['Growl', 'Splash'], [{...BLISSEY, ability: 'Flower Veil'}, RILLABOOM], ['Splash', 'Splash']),
  'flower veil keeps status off its Grass partner': pairs(
    OURS,
    [at('Toxic', 1, 1), 'Splash'],
    [{...BLISSEY, ability: 'Flower Veil'}, RILLABOOM],
    ['Splash', 'Splash']
  ),
  'symbiosis hands its item over once a resist berry is eaten': pairs(
    OURS,
    [at('Sacred Sword', 1, 1), 'Splash'],
    [{...ORANGURU, item: 'Leftovers'}, {...REGISTEEL, item: 'Chople Berry'}],
    ['Splash', 'Splash']
  ),
  'symbiosis hands its item over once a weakness policy is used': pairs(
    OURS,
    [at('Sacred Sword', 1, 1), 'Splash'],
    [{...ORANGURU, item: 'Leftovers'}, {...REGISTEEL, item: 'Weakness Policy'}],
    ['Splash', 'Splash']
  ),
  'plus raises special attack beside a minus partner': pairs(
    [{...GARCHOMP, ability: 'Plus'}, {...ARCANINE, ability: 'Minus'}],
    [at('Dragon Pulse', 1, 1), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'magnetic flux raises every plus and minus on its side': pairs(
    [{...GARCHOMP, ability: 'Plus'}, {...ARCANINE, ability: 'Minus'}],
    ['Magnetic Flux', 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'howl raises its user and its partner': pairs(OURS, ['Howl', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'howl passes over a soundproof partner': pairs([GARCHOMP, {...ARCANINE, ability: 'Soundproof'}], ['Howl', 'Splash'], THEIRS, ['Splash', 'Splash']),
  'life dew heals its user and its partner': pairs(
    [
      {...GARCHOMP, hp: 100},
      {...ARCANINE, hp: 100},
    ],
    ['Life Dew', 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'jungle healing heals and cures its user and its partner': pairs(
    [
      {...GARCHOMP, hp: 100, status: 'brn'},
      {...ARCANINE, hp: 100, status: 'psn'},
    ],
    ['Jungle Healing', 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'opportunist copies a boost a foe gains from its partner\'s move': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Opportunist'}],
    [at('Sacred Sword', 1, 1), 'Splash'],
    [BLISSEY, {...REGISTEEL, item: 'Weakness Policy'}],
    ['Splash', 'Splash']
  ),
  'sword of ruin on the attacker\'s partner lowers the target\'s defence': pairs(
    [GARCHOMP, {...ARCANINE, ability: 'Sword of Ruin'}],
    [at('Dragon Claw', 1, 1), 'Splash'],
    THEIRS,
    ['Splash', 'Splash']
  ),
  'sword of ruin on the target\'s partner lowers the target\'s defence': pairs(
    OURS,
    [at('Dragon Claw', 1, 1), 'Splash'],
    [{...BLISSEY, ability: 'Sword of Ruin'}, REGISTEEL],
    ['Splash', 'Splash']
  ),
  'sword of ruin spares its own holder': pairs(OURS, [at('Dragon Claw', 1, 0), 'Splash'], [{...BLISSEY, ability: 'Sword of Ruin'}, REGISTEEL], ['Splash', 'Splash']),
  'pastel veil keeps poison off its partner': pairs(OURS, [at('Toxic', 1, 1), 'Splash'], PASTEL_VEIL, ['Splash', 'Splash']),
  'mold breaker poisons past pastel veil': pairs(
    [{...GARCHOMP, ability: 'Mold Breaker'}, ARCANINE],
    [at('Toxic', 1, 1), 'Splash'],
    PASTEL_VEIL,
    ['Splash', 'Splash']
  ),
};

function refusal(spec: BattleSpec): string {
  try {
    projectTurn(resolve(spec));
    return 'answered';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('a guard on a side stops what the sim stops', () => {
  for (const [name, spec] of Object.entries(GUARDS)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('an ability answers for its holder\'s partner the way the sim does', () => {
  for (const [name, spec] of Object.entries(ALLIES)) it(name, () => expect(turnDifference(spec)).toBeNull(), TIMEOUT);
});

describe('what an ally changes that this cannot order is refused', () => {
  it('refuses opportunist copying a boost gained at the end of the turn', () => {
    const spec = pairs([GARCHOMP, {...ARCANINE, ability: 'Opportunist'}], ['Splash', 'Splash'], [{species: 'Blaziken', ability: 'Speed Boost'}, REGISTEEL], [
      'Splash',
      'Splash',
    ]);
    expect(refusal(spec)).toMatch(/Opportunist copies a boost gained outside a move/);
  });

  it('refuses a partner damage modifier joining two others, since their order is decided by speed', () => {
    const spec = pairs(
      [{...GARCHOMP, item: 'Life Orb'}, ARCANINE],
      [at('Sacred Sword', 1, 1), 'Splash'],
      [{...BLISSEY, ability: 'Friend Guard'}, {...REGISTEEL, item: 'Chople Berry'}],
      ['Splash', 'Splash']
    );
    expect(refusal(spec)).toMatch(/order is decided by speed/);
  });
});
