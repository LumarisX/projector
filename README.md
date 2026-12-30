# @pdz/projector

Give it a Pokémon battle state and the moves each side is making. It returns every state the turn can
end in and the exact probability of each one.

It enumerates every branch instead of sampling, and keeps probabilities as exact fractions. Branches
that end in the same state are merged. It can also answer the usual damage calculator questions: how
much a move deals, and how many uses it takes to knock the target out.

Built for [Pokémon DraftZone](https://pokemondraftzone.com). It is still changing, so pin a commit.

## Install

```sh
npm install github:LumarisX/pdz-sets#v0.1.4 github:LumarisX/projector @pkmn/dex
```

`@pdz/sets` is a peer dependency that is not on the npm registry, so it has to be named here.
`@pkmn/dex` supplies the Pokémon data. Needs Node 20 or later. Ships ESM and CommonJS builds.

## Quick start

```ts
import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {fallen, participant, probabilityWhere, projectTurn, resolve, support, toNumber} from '@pdz/projector';

const gen = new Generations(Dex).get(9);

const battle = resolve({
  gen,
  p1: {team: {species: 'Garchomp'}, action: 'Earthquake'},
  p2: {team: {species: 'Blissey'}, action: 'Splash'},
});

const turn = projectTurn(battle);

console.log(support(turn).length);
console.log(toNumber(probabilityWhere(turn, state => fallen(state, 1))));
```

```
14
0.22135416666666666
```

The 16 damage rolls, each with or without a crit, make 32 branches. They end in 14 different states,
because every branch that knocks Blissey out ends in the same one. That state's probability, 85/384,
is the knockout chance.

## Main functions

| Function | Returns |
| --- | --- |
| `resolve(spec)` | a complete battle from a partial description |
| `projectTurn(battle)` | every state a whole turn can end in |
| `nextTurn(state, actions)` | a battle ready for the next turn, from a projected state |
| `projectLine(battle, plan, turns)` | several turns in a row, one distribution per turn |
| `executeMove(battle, participant)` | every state one move can lead to, on its own |
| `actionOrder(battle)` | the orders the actions can happen in, speed ties included |
| `strikeDamage(battle, participant)` | the damage one move can deal |
| `knockout(battle, participant)` | the fewest uses that can knock the target out, and the chance they do |
| `explainStrike(battle, participant)` | the facts behind a strike, which `strikeInWords` writes as one line |
| `moddedGeneration(dex, id, mod)` | a `Generation` built from a `@pkmn/mods` mod |
| `packGeneration(gen)`, `unpackGeneration(packed)` | a `Generation` as plain JSON and back, for a browser with no dex |

`participant(side, index)` names a Pokémon by its side (0 or 1) and its place in the team.

## Reading a result

Results are a `Distribution<T>`.

| Function | Returns |
| --- | --- |
| `support(distribution)` | the outcomes, most likely first, each with a `value` and a `probability` |
| `probabilityWhere(distribution, test)` | the total probability of the outcomes that pass a test |
| `marginal(distribution, 'crits')` | the probability of each crit count (`'hits'` works the same way) |
| `toNumber(probability)` | a fraction as a decimal |

## Describing a battle

Only `gen`, a species and an action for each side are required. Everything else has a default, so a
spec always resolves to one specific battle. To cover an unknown set, project each candidate and
weight the results yourself.

```ts
resolve({
  gen,
  p1: {
    team: {species: 'Dragapult', level: 50, evs: {atk: 252, spe: 252}, item: 'Choice Band'},
    action: 'Dragon Darts',
  },
  p2: {
    team: {species: 'Blissey', ability: 'Natural Cure', boosts: {def: 2}},
    action: 'Splash',
  },
  field: {weather: 'Sunny Day', pseudoWeather: ['Trick Room']},
});
```

**Battle**

| Field | Default |
| --- | --- |
| `gameType` | `'singles'` (or `'doubles'`) |
| `field` | no weather, terrain or rooms |
| `turn` | 1 |

**Side**

| Field | Default |
| --- | --- |
| `team` | required: one Pokémon or an array |
| `action` | required: one action, or an array with one per active Pokémon |
| `active` | `[0]`, the team indexes that are out |
| `conditions` | none (screens, hazards and so on) |

**Action.** A move name, or one of:

- `{move, target?, mega?, replacement?}`. `target` is `{side, position}`, and is needed when a move
  has two foes to choose from. `replacement` is the team index that comes in after a move like U-turn.
- `{switch}`, the team index to switch to.

**Pokémon**

| Field | Default |
| --- | --- |
| `species` | required |
| `level` | 100, or 50 under Champions rules |
| `nature` | Serious |
| `evs`, `ivs` | 0 and 31. Under Champions rules `evs` are stat points |
| `stats` | worked out from the fields above |
| `ability` | the species' first ability |
| `item` | none |
| `moves`, `pp` | the moves its actions name, at full PP |
| `hp` | full |
| `status`, `boosts`, `volatiles` | none |
| `teraType`, `terastallized` | the species' first type, not terastallized |
| `gender` | the species' fixed gender, or male |
| `happiness` | 255 |
| `activeTurns` | the battle's turn number |

A condition is a name such as `'brn'`, or `{id, state}` when it has a counter:
`{id: 'tox', state: {stage: 3}}`. Sleep and confusion always need theirs:
`{id: 'slp', state: {time: 2, startTime: 3}}` and `{id: 'confusion', state: {time: 3}}`.

## Several turns

`projectLine` asks your plan for the next actions, once for each state still going.

```ts
import {projectLine} from '@pdz/projector';

const line = projectLine(
  resolve({
    gen,
    p1: {team: {species: 'Garchomp', moves: ['Swords Dance', 'Earthquake']}, action: 'Swords Dance'},
    p2: {team: {species: 'Snorlax', item: 'Leftovers', moves: ['Body Slam']}, action: 'Body Slam'},
  }),
  () => ({p1: 'Earthquake', p2: 'Body Slam'}),
  2
);

console.log(line.map(turn => toNumber(probabilityWhere(turn, state => fallen(state, 1)))));
```

```
[ 0, 0.03854166666666667 ]
```

The number of states grows quickly with each turn. An outcome stops advancing once a Pokémon has
fainted and needs replacing.

## Damage on its own

```ts
import {explainStrike, knockout, strikeInWords} from '@pdz/projector';

const strike = resolve({
  gen,
  p1: {team: {species: 'Garchomp', item: 'Choice Band', evs: {atk: 252}}, action: 'Earthquake'},
  p2: {team: {species: 'Snorlax', evs: {hp: 252}}, action: 'Splash'},
});

console.log(strikeInWords(explainStrike(strike, participant(0, 0))));
console.log(knockout(strike, participant(0, 0)));
```

```
Choice Band Garchomp Earthquake vs. Snorlax: 66.4 - 78.4%, 2HKO
{ uses: 2, chance: { numerator: 1n, denominator: 1n } }
```

A strike follows damage calculator conventions, which are not the same as a full turn:

- The move always connects, and does not crit by chance unless you pass `{crits: 'rolled'}`.
- The attacker's own stat drops and recoil are left out.
- The defender is followed from hit to hit, so Multiscale, Focus Sash and berries count.
- One end of turn passes between uses, so Leftovers counts.
- State most entry abilities yourself: Intimidate as a boost, Drought as weather.
- `knockout` returns `null` past four uses.

## Champions rules

Build the generation from the `champions` mod in `@pkmn/mods`:

```ts
import * as Champions from '@pkmn/mods/champions';
import {moddedGeneration} from '@pdz/projector';

const champions = moddedGeneration(Dex, 'champions', Champions);
```

## What it refuses

Anything it does not model throws `Refused` with the reason, so it never returns a guess.

```ts
import {Refused} from '@pdz/projector';

try {
  projectTurn(resolve({gen, p1: {team: {species: 'Clefable'}, action: 'Metronome'}, p2: {team: {species: 'Blissey'}, action: 'Splash'}}));
} catch (error) {
  if (!(error instanceof Refused)) throw error;
  console.log(error.message);
}
```

```
the move "Metronome" uses another move drawn at runtime, which is permanently outside what this models
```

The main limits today:

- Gen 9 and Champions rules only.
- Many moves with special behavior are refused in a full turn, such as Substitute, Transform and Future Sight.
  `strikeDamage` accepts more of them, because side effects do not matter to it.
- Replacing a fainted Pokémon is not modelled.
- It never picks a move. What each side does is always part of the input.

## Development

```sh
npm install
npm run typecheck
npm test
npm run build
```

The tests compare whole turns against `@pkmn/sim`, with every random decision forced, and require the
probabilities to match exactly. The simulator's answers are cached in `.oracle-cache/`, so the first
run is slow. `npm run test:fresh` clears that cache first. `npm run todo` lists what is not modelled yet.

## License

[MIT](LICENSE)

Pokémon and its names are trademarks of Nintendo, Creatures Inc. and GAME FREAK inc. This is an
unofficial fan project with no affiliation to them.
