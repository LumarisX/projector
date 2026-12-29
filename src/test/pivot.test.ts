import type {ActionSpec, BattleSpec, ConditionSpec, FieldSpec, PokemonSpec, SideActionSpec} from '../spec';
import {resolve} from '../spec';
import {projectTurn} from '../turn';
import {turnDifference} from './comparison';
import {gen} from './dex';

const TIMEOUT = 300_000;

const PIVOT: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', moves: ['U-turn', 'Volt Switch', 'Flip Turn', 'Teleport', 'Parting Shot', 'Chilly Reception']};

const PASSER: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', moves: ['Baton Pass', 'Shed Tail']};

const BLISSEY: PokemonSpec = {species: 'Blissey', ability: 'Natural Cure', moves: ['Splash']};

const CORVIKNIGHT: PokemonSpec = {species: 'Corviknight', ability: 'Pressure', moves: ['Splash']};

const SNORLAX: PokemonSpec = {species: 'Snorlax', ability: 'Thick Fat', moves: ['Tackle', 'Protect', 'Splash']};

function pivoting(
  move: SideActionSpec,
  team: readonly PokemonSpec[],
  foe: PokemonSpec = SNORLAX,
  foeMove: SideActionSpec = 'Tackle',
  extra: {readonly conditions?: readonly ConditionSpec[]; readonly field?: FieldSpec} = {}
): BattleSpec {
  return {
    gen,
    ...(extra.field === undefined ? {} : {field: extra.field}),
    p1: {team: [...team], action: move},
    p2: {team: foe, action: foeMove, ...(extra.conditions === undefined ? {} : {conditions: extra.conditions})},
  };
}

const ATTACKER: readonly PokemonSpec[] = [{species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle', 'U-turn', 'Dragon Tail', 'Crunch']}];

const SNORLAX_BUTTON: PokemonSpec = {...SNORLAX, item: 'Eject Button'};

const SNORLAX_PACK: PokemonSpec = {...SNORLAX, item: 'Eject Pack'};

const PACKER: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', item: 'Eject Pack', moves: ['Close Combat']};

const SNARLER: PokemonSpec = {species: 'Garchomp', ability: 'Rough Skin', moves: ['Snarl']};

function ejecting(holder: PokemonSpec, move: string, attackers: readonly PokemonSpec[] = ATTACKER, swapped?: PokemonSpec): BattleSpec {
  return {gen, p1: {team: [...attackers], action: move}, p2: {team: [swapped ?? holder, BLISSEY], action: 'Tackle'}};
}

const EXITER: PokemonSpec = {species: 'Garchomp', ability: 'Emergency Exit', moves: ['Splash']};

const SNORLAX_ROUGH: PokemonSpec = {...SNORLAX, ability: 'Rough Skin'};

function exiting(holder: PokemonSpec, move = 'Tackle', attacker: PokemonSpec = ATTACKER[0]!, attackerBench: readonly PokemonSpec[] = []): BattleSpec {
  return {gen, p1: {team: [attacker, ...attackerBench], action: move}, p2: {team: [holder, BLISSEY], action: 'Splash'}};
}

function to(move: string, replacement: number): ActionSpec {
  return {move, replacement};
}

describe('a Pokemon switching itself out matches the sim, whole turn', () => {
  const cases: {readonly [what: string]: BattleSpec} = {
    'U-turn into the only Pokemon on the bench, which takes the slower hit': pivoting('U-turn', [PIVOT, BLISSEY]),
    'U-turn into the declared replacement of two': pivoting(to('U-turn', 2), [PIVOT, BLISSEY, CORVIKNIGHT]),
    'U-turn into Protect, which keeps its user in': pivoting('U-turn', [PIVOT, BLISSEY], SNORLAX, 'Protect'),
    'U-turn knocking out its target, which still switches': {gen, p1: {team: [PIVOT, BLISSEY], action: 'U-turn'}, p2: {team: [{...SNORLAX, hp: 1}, CORVIKNIGHT], action: 'Tackle'}},
    'U-turn knocking out the last foe, which ends the battle before the switch': pivoting('U-turn', [PIVOT, BLISSEY], {...SNORLAX, hp: 1}),
    'U-turn into a Substitute, which still switches': pivoting('U-turn', [PIVOT, BLISSEY], {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 100}}]}),
    'U-turn with nobody able to come in': pivoting('U-turn', [PIVOT]),
    'U-turn into Rough Skin that knocks its user out, which stops the switch': pivoting(
      'U-turn',
      [{...PIVOT, hp: 5}, BLISSEY],
      {species: 'Garchomp', ability: 'Rough Skin', moves: ['Splash']},
      'Splash'
    ),
    'U-turn after a faster foe has moved': pivoting('U-turn', [{...PIVOT, species: 'Snorlax'}, BLISSEY], {species: 'Dragapult', ability: 'Clear Body', moves: ['Tackle']}),
    'Volt Switch into a Ground type, which keeps its user in': pivoting('Volt Switch', [PIVOT, BLISSEY], {species: 'Garchomp', ability: 'Rough Skin', moves: ['Splash']}, 'Splash'),
    'Flip Turn': pivoting('Flip Turn', [PIVOT, BLISSEY]),
    'Regenerator healing a Pokemon that U-turns out': pivoting('U-turn', [{species: 'Toxapex', ability: 'Regenerator', moves: ['U-turn'], hp: 100}, BLISSEY]),
    'Intimidate from the Pokemon a U-turn brings in': pivoting('U-turn', [PIVOT, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}]),
    'Stealth Rock on the Pokemon a U-turn brings in': {gen, p1: {team: [PIVOT, CORVIKNIGHT], action: 'U-turn', conditions: ['stealthrock']}, p2: {team: SNORLAX, action: 'Tackle'}},
    'Life Orb recoil knocking out a U-turn user, which stops the switch': pivoting('U-turn', [{...PIVOT, item: 'Life Orb', hp: 10}, BLISSEY]),
    'U-turn into a Red Card, which drags its user out instead': pivoting(to('U-turn', 1), [PIVOT, BLISSEY, CORVIKNIGHT], {...SNORLAX, item: 'Red Card'}),
    'Teleport, moving last': pivoting('Teleport', [PIVOT, BLISSEY]),
    'Teleport failing with nobody able to come in': pivoting('Teleport', [PIVOT]),
    'Parting Shot lowering both stats and switching': pivoting('Parting Shot', [PIVOT, BLISSEY]),
    'Parting Shot into Clear Body, which keeps its user in': pivoting('Parting Shot', [PIVOT, BLISSEY], {...SNORLAX, ability: 'Clear Body'}),
    'Parting Shot into Mirror Armor, which reflects the drops and still switches': pivoting('Parting Shot', [PIVOT, BLISSEY], {species: 'Corviknight', ability: 'Mirror Armor', moves: ['Tackle']}),
    'Parting Shot into a Substitute, which it ignores': pivoting('Parting Shot', [PIVOT, BLISSEY], {...SNORLAX, volatiles: [{id: 'substitute', state: {hp: 100}}]}),
    'Chilly Reception setting snow and switching': pivoting('Chilly Reception', [PIVOT, BLISSEY]),
    'Chilly Reception switching even when snow is already up': pivoting('Chilly Reception', [PIVOT, BLISSEY], SNORLAX, 'Tackle', {field: {weather: 'snowscape'}}),
    'Baton Pass handing on boosts and a Substitute': pivoting('Baton Pass', [
      {...PASSER, boosts: {atk: 2, spe: -1}, volatiles: [{id: 'substitute', state: {hp: 50}}, {id: 'focusenergy', state: {}}]},
      BLISSEY,
    ]),
    'Baton Pass leaving behind what cannot be copied': pivoting('Baton Pass', [{...PASSER, volatiles: [{id: 'flashfire', state: {}}]}, BLISSEY]),
    'Baton Pass failing with nobody able to come in': pivoting('Baton Pass', [{...PASSER, boosts: {def: 1}}]),
    'Shed Tail leaving a Substitute for the Pokemon it brings in': pivoting('Shed Tail', [PASSER, BLISSEY]),
    'Shed Tail leaving a Substitute that outlasts the turn': pivoting('Shed Tail', [PASSER, BLISSEY], SNORLAX, 'Splash'),
    'Shed Tail leaving boosts behind': pivoting('Shed Tail', [{...PASSER, boosts: {atk: 2}}, BLISSEY]),
    'Shed Tail dropping a Sitrus Berry holder to half on its way out': pivoting('Shed Tail', [{...PASSER, item: 'Sitrus Berry'}, BLISSEY]),
    'Shed Tail failing at half hp': pivoting('Shed Tail', [{...PASSER, hp: 50}, BLISSEY]),
    'Shed Tail failing behind a Substitute': pivoting('Shed Tail', [{...PASSER, volatiles: [{id: 'substitute', state: {hp: 50}}]}, BLISSEY]),
    'Eject Button sending its holder out before it moves': ejecting(SNORLAX_BUTTON, 'Tackle'),
    'Eject Button bringing in the declared replacement of two': {
      gen,
      p1: {team: ATTACKER, action: 'Tackle'},
      p2: {team: [SNORLAX_BUTTON, BLISSEY, CORVIKNIGHT], action: to('Tackle', 2)},
    },
    'Eject Button cancelling the U-turn that hit it': ejecting(SNORLAX_BUTTON, 'U-turn', [PIVOT, BLISSEY]),
    'Eject Button held back by a Substitute': ejecting({...SNORLAX_BUTTON, volatiles: [{id: 'substitute', state: {hp: 200}}]}, 'Tackle'),
    'Eject Button with nobody able to come in': {gen, p1: {team: ATTACKER, action: 'Tackle'}, p2: {team: SNORLAX_BUTTON, action: 'Tackle'}},
    'Eject Button giving way to Dragon Tail': ejecting(SNORLAX_BUTTON, 'Dragon Tail'),
    'Eject Button kept by a Sheer Force attack': ejecting(SNORLAX_BUTTON, 'Crunch', [{species: 'Garchomp', ability: 'Sheer Force', moves: ['Crunch']}]),
    'Eject Button on a holder knocked out': ejecting({...SNORLAX_BUTTON, hp: 1}, 'Tackle'),
    'Eject Button on a holder that already moved': ejecting(SNORLAX_BUTTON, 'Tackle', [{species: 'Snorlax', ability: 'Thick Fat', moves: ['Tackle']}], {species: 'Dragapult', ability: 'Clear Body', item: 'Eject Button', moves: ['Tackle']}),
    'Eject Pack sending out a Close Combat user after its move': {
      gen,
      p1: {team: [{...PACKER, moves: ['Close Combat']}, BLISSEY], action: 'Close Combat'},
      p2: {team: SNORLAX, action: 'Tackle'},
    },
    'Eject Pack sending out a target whose stat fell, before it moves': {
      gen,
      p1: {team: SNARLER, action: 'Snarl'},
      p2: {team: [SNORLAX_PACK, BLISSEY], action: 'Tackle'},
    },
    'Eject Pack kept by Clear Body': {
      gen,
      p1: {team: SNARLER, action: 'Snarl'},
      p2: {team: [{...SNORLAX_PACK, ability: 'Clear Body'}, BLISSEY], action: 'Tackle'},
    },
    'Eject Pack with nobody able to come in': {
      gen,
      p1: {team: SNARLER, action: 'Snarl'},
      p2: {team: SNORLAX_PACK, action: 'Tackle'},
    },
    'Eject Pack answering an Intimidate a U-turn brings in': {
      gen,
      p1: {team: [PIVOT, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}], action: 'U-turn'},
      p2: {team: [SNORLAX_PACK, BLISSEY], action: 'Tackle'},
    },
    'Eject Pack answering an Intimidate that switched in as an action': {
      gen,
      p1: {team: [{species: 'Garchomp', ability: 'Rough Skin', moves: ['Tackle']}, {species: 'Gyarados', ability: 'Intimidate', moves: ['Splash']}], action: {switch: 1}},
      p2: {team: [SNORLAX_PACK, BLISSEY], action: 'Tackle'},
    },
    'Eject Pack ignoring the drops of Parting Shot': {gen, p1: {team: [PIVOT, BLISSEY], action: 'Parting Shot'}, p2: {team: [SNORLAX_PACK, CORVIKNIGHT], action: 'Tackle'}},
    'Eject Pack passing up its only chance while an Eject Button is sending the foe out': {
      gen,
      p1: {team: [{...PACKER, moves: ['Close Combat']}, BLISSEY], action: 'Close Combat'},
      p2: {team: [SNORLAX_BUTTON, CORVIKNIGHT], action: 'Tackle'},
    },
    'Emergency Exit sending out a holder a hit drops to half': exiting({...EXITER, hp: 200}),
    'Emergency Exit staying in when a hit leaves it above half': exiting({...EXITER, hp: 300}),
    'Emergency Exit staying in when it started at half': exiting({...EXITER, hp: 170}),
    'Wimp Out sending out a holder a hit drops to half': exiting({...EXITER, ability: 'Wimp Out', hp: 200}),
    'Emergency Exit kept in by a Sitrus Berry that heals it back over half': exiting({...EXITER, hp: 200, item: 'Sitrus Berry'}),
    'Emergency Exit on a holder knocked out': exiting({...EXITER, hp: 10}),
    'Emergency Exit kept from firing by a Sheer Force attack': exiting({...EXITER, hp: 200}, 'Crunch', {species: 'Garchomp', ability: 'Sheer Force', moves: ['Crunch']}),
    'Emergency Exit cancelling the U-turn that hit it': exiting({...EXITER, hp: 200}, 'U-turn', PIVOT, [BLISSEY]),
    'Emergency Exit with nobody able to come in': {gen, p1: {team: ATTACKER, action: 'Tackle'}, p2: {team: {...EXITER, hp: 200}, action: 'Splash'}},
    'Emergency Exit on an attacker that Rough Skin drops to half': {
      gen,
      p1: {team: [{...EXITER, hp: 200, moves: ['Tackle']}, BLISSEY], action: 'Tackle'},
      p2: {team: SNORLAX_ROUGH, action: 'Splash'},
    },
    'Emergency Exit on an attacker that Life Orb drops to half': {
      gen,
      p1: {team: [{...EXITER, hp: 200, item: 'Life Orb', moves: ['Tackle']}, BLISSEY], action: 'Tackle'},
      p2: {team: SNORLAX, action: 'Splash'},
    },
    'Emergency Exit on a Pokemon that Stealth Rock drops to half as it switches in': {
      gen,
      p1: {team: [{...SNORLAX, moves: ['Tackle']}, {...EXITER, hp: 190}], action: {switch: 1}, conditions: ['stealthrock']},
      p2: {team: SNORLAX, action: 'Tackle'},
    },
    'Emergency Exit ignoring Stealth Rock on a Pokemon dragged in': {
      gen,
      p1: {team: {...SNORLAX, moves: ['Dragon Tail']}, action: 'Dragon Tail'},
      p2: {team: [{...SNORLAX, moves: ['Splash']}, {...EXITER, hp: 190}], action: 'Splash', conditions: ['stealthrock']},
    },
  };

  for (const [what, spec] of Object.entries(cases)) {
    it(`agrees on ${what}`, () => {
      expect(turnDifference(spec)).toBeNull();
    }, TIMEOUT);
  }

  it('refuses a switch with more than one Pokemon able to come in and none declared', () => {
    expect(() => projectTurn(resolve(pivoting('U-turn', [PIVOT, BLISSEY, CORVIKNIGHT])))).toThrow(/no replacement was declared/);
  });

  it('refuses a replacement that is already active or fainted when the spec is read', () => {
    expect(() => resolve(pivoting(to('U-turn', 0), [PIVOT, BLISSEY]))).toThrow(/already active/);
    expect(() => resolve(pivoting(to('U-turn', 1), [PIVOT, {...BLISSEY, hp: 0}]))).toThrow(/has fainted/);
  });

  it('refuses a U-turn ahead of a foe still to use Pursuit', () => {
    const spec = pivoting('U-turn', [PIVOT, BLISSEY], {species: 'Snorlax', ability: 'Thick Fat', moves: ['Pursuit']}, 'Pursuit');
    expect(() => projectTurn(resolve(spec))).toThrow(/Pursuit/);
  });
});
