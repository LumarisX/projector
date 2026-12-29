# Battle Projector

Given a Pokémon battle state, it computes **every state that can result and how likely each is** —
exactly, by enumerating branches rather than sampling them.

```
 hp    probability
  0    85/384    22.14%   ← every roll and crit that kills, merged into one outcome
  3    23/384     5.99%
  9    23/384     5.99%
 17    23/384     5.99%
  …
```

Probabilities are exact rationals, not floats. Branches that reach the same state merge and their
probabilities add — which is both the correctness mechanism and what keeps the state space
tractable.

## Status

Milestone 1 — one two-sided turn, oracle-exact — is **done** (2026-09-14): `src/test/golden.test.ts`
is a named two-sided turn whose every branch matches a forced-branch `@pkmn/sim` run exactly, rational
against rational. What you can call today:

| | |
| --- | --- |
| ✅ `resolve(spec)` | build a complete battle from a partial description |
| ✅ `executeMove(battle, place)` | the full distribution of states one move reaches — everything asked before it is used (full paralysis, the sleep counter, a thaw, a flinch, confusion's hit on its own user), then its pp, then multi-hit, accuracy, crits, damage rolls, endurance effects, stat boosts and item consumption |
| ✅ `actionOrder(battle)` | the distribution of orders the declared actions resolve in, including speed ties |
| ✅ `projectTurn(battle)` | a whole two-sided turn — ordering, both moves, then the residual step, ending where the sim's turn ends |
| ✅ `residuals(battle)` | the end-of-turn step on its own: weather damage, the status chip, Leftovers and every duration ticking down |
| ✅ `nextTurn(state, {p1, p2})` | the next turn of a projected state, its moves named the way a spec names them; PP, boosts, a mega evolution and everything else the turn left behind carry |
| ✅ `projectLine(battle, plan, turns)` | a run of turns, one distribution per turn, a plan naming each turn's moves from the state it starts in; an outcome that has ended rides along unchanged |
| ✅ `strikeDamage(battle, place)` | what one move deals on its own, as a distribution over damage |
| ✅ `knockout(battle, place)` | the first number of uses that can knock the target out, and the exact chance that many do |
| ✅ `packGeneration(gen)`, `unpackGeneration(packed)` | a `Generation` as plain JSON and back, for a browser that has no dex |

Gen 9 only, standard or Champions rules (a generation whose mod id starts with `champions`). One
Pokémon a side: a singles battle, or two Pokémon of a doubles battle facing each other with
`gameType: 'doubles'`. Mega evolution, at the start or during the turn, including a mega that brings
weather. Sitrus Berry, the resist berries,
choice items with their lock, and Light Clay with the other duration items. No switching, and no on-entry
abilities beyond a mega's weather — hazards and screens can be set, but nothing switches into them. A move whose behaviour lives in a handler `@pkmn/data` strips is refused
rather than answered, which is most of the dex; see
[`docs/SCOPE.md`](docs/SCOPE.md) for the full boundary.

Generation data is read, never hardcoded: a mod that raises a move's base power changes the projection
with no code change, and the projection still matches the simulator running that same mod
(`src/test/mod.test.ts`).

## Install

```sh
npm install github:LumarisX/projector
```

You also need a dex to build a `Generation` with. `@pkmn/data` comes along as a dependency, but the
data itself does not — install one of `@pkmn/dex`, `@pkmn/sim` or `@pkmn/mods` yourself:

```sh
npm install @pkmn/dex
```

Node 20+. Ships both ESM and CJS builds.

For Champions rules, add `@pkmn/mods` and build the generation from its `champions` mod. Any mod id
starting with `champions` plays Champions rules:

```ts
import {Dex} from '@pkmn/dex';
import * as Champions from '@pkmn/mods/champions';
import {moddedGeneration} from '@pdz/projector';

const gen = moddedGeneration(Dex, 'champions', Champions);
```

## Quick start

```ts
import {Generations} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import {resolve, executeMove, support, participant, vitalsAt, toNumber} from '@pdz/projector';

const gen = new Generations(Dex).get(9);

const battle = resolve({
  gen,
  p1: {team: {species: 'Garchomp'}, action: 'Earthquake'},
  p2: {team: {species: 'Blissey'}, action: 'Splash'},
});

const attacker = participant(0, 0);
const defender = participant(1, 0);

const outcomes = support(executeMove(battle, attacker))
  .map(entry => ({hp: vitalsAt(entry.value.battle, defender).hp, probability: entry.probability}))
  .sort((a, b) => a.hp - b.hp);

for (const {hp, probability} of outcomes) {
  console.log(`${hp}\t${probability.numerator}/${probability.denominator}\t${(toNumber(probability) * 100).toFixed(2)}%`);
}
```

```
0	85/384	22.14%
3	23/384	5.99%
9	23/384	5.99%
17	23/384	5.99%
23	23/384	5.99%
30	23/384	5.99%
36	23/384	5.99%
44	23/384	5.99%
50	23/384	5.99%
57	23/384	5.99%
63	23/384	5.99%
69	23/384	5.99%
77	23/384	5.99%
83	23/384	5.99%
```

Fourteen outcomes, not 32. The 16 damage rolls crossed with the crit branch would be 32 leaves, but
every roll that leaves Blissey at 0 HP is the *same resulting state*, so they collapse into one
outcome at 85/384 — and that is the KO chance, derived rather than estimated. Nobody wrote a rule
saying the crit stops mattering once the move kills; it falls out of keying outcomes by resulting
state.

## Reading a projection

A projection is a `Distribution<T>`: a set of outcomes with exact `bigint` weights.

```ts
import {support, marginal, probabilityOf, toNumber} from '@pdz/projector';

support(distribution);   // Entry<T>[] — {key, value, probability, labels}, most likely first
marginal(distribution, 'crits');   // ReadonlyMap<LabelValue, Rational>
toNumber(rational);      // when you want a float for display
```

**Labels** are per-axis telemetry that rides *inside* a merged outcome instead of splitting it.
`crits` and `hits` are recorded on every execution:

```ts
marginal(executeMove(battle, attacker), 'crits');
// Map { 1 => 1/24, 0 => 23/24 }

// Greninja Hydro Pump into Blissey — an 80%-accurate move
marginal(executeMove(missable, attacker), 'hits');
// Map { 1 => 4/5, 0 => 1/5 }
```

Two paths differing only in crit count still merge into one outcome; the counts add inside it. A
label must never key a state.

## Writing a spec

`resolve` is the **only** place defaulting happens. Write as little or as much as you like — a spec
always resolves to exactly one complete battle.

```ts
resolve({
  gen,
  p1: {
    team: {species: 'Dragapult', level: 50, evs: {atk: 252, spe: 252}, item: 'Choice Band'},
    action: 'Dragon Darts',
  },
  p2: {
    team: {species: 'Blissey', ability: 'Natural Cure', hp: 400, boosts: {def: 2}},
    action: {move: 'Seismic Toss', target: {side: 0, position: 0}},
  },
  field: {weather: 'Sunny Day', pseudoWeather: ['Trick Room']},
});
```

### `BattleSpec`

| field | | |
| --- | --- | --- |
| `gen` | **required** | a `@pkmn/data` `Generation` |
| `gameType` | `'singles'` | `'doubles'` assumes every slot outside the projection is filled: spread moves take 0.75 and screens 2732/4096 |
| `p1`, `p2` | **required** | `SideSpec` |
| `field` | `FieldSpec` | no weather, terrain, screens or room |
| `turn` | `number` | 1 |

### `SideSpec`

| field | | |
| --- | --- | --- |
| `team` | **required** | one `PokemonSpec`, or an array. A side given only an active is a team of one |
| `action` | **required** | a move name, an `ActionSpec`, or an array of either — one per active |
| `active` | `number[]` | `[0]` — which team indices are out |
| `conditions` | `ConditionSpec[]` | none |

An `ActionSpec` is `{move: string, target?: {side, position?}, mega?: boolean}`. Targeting defaults to
the opposing Pokémon in the mirrored position, so in singles you can just write the move name. `mega`
evolves the Pokémon before the turn is ordered; it needs the stone for its species as its `item`. To start
already evolved, name the mega forme as the species.

### `PokemonSpec`

| field | default | |
| --- | --- | --- |
| `species` | **required** | |
| `level` | 100 | 50 under Champions rules |
| `nature` | Serious | |
| `evs` / `ivs` | 0 / 31 | partial tables, filled per stat; under Champions rules `evs` are stat points and IVs do not count |
| `ability` | the species' first listed ability | Showdown's own default |
| `item` / `lastItem` | none | an unspecified item is **no item**, not a distribution over items |
| `gender` | the species' fixed gender, else male | Attract, Rivalry and Cute Charm read it |
| `happiness` | 255 | Return and Frustration read it |
| `moves` | the moves the actions name | a full moveset matters only once PP is tracked |
| `pp` | full | one entry per move slot |
| `hp` | full | |
| `status` | none | `ConditionSpec` |
| `boosts` | all zero | partial table |
| `volatiles` | none | `ConditionSpec[]` |
| `teraType` | the species' first type | |
| `terastallized` | `false` | |
| `activeTurns` | the battle's `turn` | turns since it came in, counting this one; `1` is its first turn out (Fake Out, First Impression). Right by default when nothing has switched. Only an active Pokémon has it |

A `ConditionSpec` is a name (`'brn'`, `'Trick Room'`) or `{id, state}` when a condition carries
counters — `{id: 'tox', state: {stage: 3}}`. A condition that *starts* in more than one state has to
be spelled out rather than defaulted: sleep is `{id: 'slp', state: {time: 2, startTime: 3}}` and
confusion is `{id: 'confusion', state: {time: 3}}`, since neither the turn it wakes on nor the turn
it snaps out on is a choice this library will make for you.

**Defaults are completion, not uncertainty.** A sparse spec resolves to one battle, and the
projection is exact for *that* battle — a different claim from exact for the matchup you had in mind.
An unknown set is a mixture you assemble outside, by projecting each candidate and weighting the
results.

## Several turns

A projected state is projectable again. `nextTurn` names its next moves, and `projectLine` runs that
for as many turns as you ask, calling your plan once per state still going:

```ts
import {resolve, projectLine, ppLeft, fallen, over, probabilityWhere, participant, toNumber} from '@pdz/projector';

const staraptor = participant(1, 0);

const line = projectLine(
  resolve({
    gen,
    p1: {team: {species: 'Klefki', ability: 'Prankster', item: 'Leftovers', moves: ['Iron Defense', 'Draining Kiss']}, action: 'Iron Defense'},
    p2: {team: {species: 'Staraptor', item: 'Staraptite', moves: ['Close Combat', 'Brave Bird']}, action: {move: 'Close Combat', mega: true}},
  }),
  state => ({
    p1: state.vitals.turn <= 3 ? 'Iron Defense' : 'Draining Kiss',
    p2: ppLeft(state, staraptor, 'Close Combat') > 0 ? 'Close Combat' : 'Brave Bird',
  }),
  30
);

const last = line[line.length - 1];
toNumber(probabilityWhere(last, state => fallen(state, 1) && !fallen(state, 0)));
```

The plan is yours: the projector never picks a move. A line stops early once every outcome has
`over` — a side `fallen`, or a Pokémon waiting on a replacement, which is not modelled. PP is spent
and carried, so a plan that keeps choosing a move it has run dry is refused on the turn it chooses
it; a Pokémon out of PP would Struggle, which is not modelled either.

## A move on its own

`strikeDamage` and `knockout` answer the damage calculator's question: how hard does this hit, and how
many uses does it take?

```ts
import {knockout, strikeDamage} from '@pdz/projector';

support(strikeDamage(battle, attacker));   // each damage the move can deal, and how likely it is
knockout(battle, attacker);                // {uses: 2, chance: {numerator, denominator}}, or null past four uses
```

A strike is not a turn. It follows a fixed convention:

- The move connects and does not crit by chance. Pass `{crits: 'rolled'}` to include crits. A move that always crits
  does so either way.
- The attacker is the same at every use, so its own stat drops, recoil and lost items are left out. So are the move's
  added effects, trapping included. What changes the move's power does count: a Gem is spent, a Stellar boost is spent,
  and Metronome, Fury Cutter, Echoed Voice and Rollout build up.
- What an ability did on entry is for the caller to state: Intimidate as a boost, Drought as weather. Protosynthesis,
  Quark Drive and Booster Energy are the exception, and charge on their own. A Booster Energy holder picks its stat
  before the boosts you state, since it charges on entry.
- On a speed tie neither side counts as faster.
- In doubles the strike lands on the target in view. Dragon Darts gives it one hit, or both when its partner has fainted
  or cannot be hit. A move an ability or Follow Me draws elsewhere deals it 0.
- Counter, Mirror Coat, Metal Burst, Comeuppance and Bide return the damage of the move the foe declares, taken to have
  struck first. They refuse when the foe declares a move that deals none, so name the move to answer.
- What a hit always takes from the target is followed: an item lost to Knock Off or Thief, a berry to Bug Bite, boosts
  to Clear Smog, the air under Thousand Arrows. Its lowered stats, status and trapping are not.
- The defender's state is followed from hit to hit: Multiscale, Sturdy, Focus Sash, Disguise, berries, Stamina and
  the rest.
- Between uses the turn ends once, so Leftovers and Black Sludge act `uses - 1` times.
- A move that waits on the foe or on an earlier turn (Sucker Punch, Fake Out) is taken as usable.
- A hit count that varies stays in the distribution. Bullet Seed is two to five hits, never an assumed three.

`explainStrike` gathers a strike's facts, and `strikeInWords` writes them as one short line:

```ts
import {explainStrike, strikeInWords} from '@pdz/projector';

strikeInWords(explainStrike(battle, attacker));
// Choice Band Garchomp Earthquake vs. Snorlax: 66.4 - 78.4%, 2HKO
```

`factors` holds what changed the answer. Each item, ability, boost, status, Tera, effect, weather, terrain and side
condition is taken away on its own and the strike worked out again; it is named only if the damage or the knockout odds
moved. Two that cover for each other are both left out. Pass `{factors: false}` to skip that work, and format the facts
yourself when a page wants another layout.

A strike answers more moves and items than a whole turn does, since what they do besides damage no longer matters. The
extra entries live in `src/strike`, and `projectTurn` still refuses them.

`PokemonSpec.stats` states final stats outright, for a caller that has already worked them out. A forme whose base
stats differ in one of them is then left out, and changing into it refuses, since its stats cannot be known. Give EVs,
IVs and nature instead for a Pokemon that changes forme.

## Refusals

Anything outside the supported class **raises `Refused`** rather than returning a plausible number.
There is no silent no-op and no approximation.

```ts
import {Refused} from '@pdz/projector';

try {
  executeMove(battle, attacker);
} catch (error) {
  if (error instanceof Refused) console.error(error.message);
  else throw error;
}
```

Messages say what was refused and why:

```
this generation has no species "Notamon"
this generation has no move "Not A Move"
the move "Seismic Toss" deals a fixed amount of damage, which this does not model
the move "Gyro Ball" works out its own base power, which this does not model
the move "Swords Dance" deals no damage
the ability "angerpoint" is not supported
a Pokemon under "taunt" could not have chosen "Splash", which this refuses rather than answering anyway
```

That last one is a different kind of refusal, and worth knowing about: Taunt, Gravity and Assault Vest
take a move *out of the request* rather than stopping it, so a battle where one of them is up and that
move is declared is a battle the sim would never have allowed. The declared action is refused, the way
an illegal target is.

Support is tracked **per hook**, not per name: an ability may be reviewed for damage and refused for
accuracy, and it will say so. That is what makes "supported" an honest claim.

## What this is not

- **Not only a damage calculator.** `@smogon/calc` answers "how much damage" with a min–max range and an
  approximated KO chance. `strikeDamage` and `knockout` answer that question exactly, but they are a narrow
  query beside the projection, with the convention above, and never a stand-in for `projectTurn`.
- **Not a battle simulator.** It steps a battle forward the way a simulator does, but a simulator
  resolves the RNG and hands back **one** of the possible next states. This hands back **all** of
  them, with weights. `@pkmn/sim` is the *oracle* this is tested against, never a runtime dependency.
- **Not a solver or a search.** There is no objective, no game tree, and it never chooses anything.
  What each side does is part of the state you hand it. It pushes a probability distribution forward,
  which is a Markov chain evolution.

## The shape

```
spec ──defaults──▶ battle ──project──▶ projection
                     ▲                      │
                     └─────── select ───────┤
                                            └── analyse ──▶ KO probability, damage range,
                                                            survival curve, charts, text
```

A battle is self-contained — the teams, who is out, at what HP, and what each side is attempting this
turn. Select one result out of a projection and it is projectable again, so N turns is the same call
N times, as far as no line needs a replacement sent in. Analysis is a layer of functions over a
projection, never baked into it.

## Development

```sh
npm run typecheck
npm test              # jest on 4 workers, sim answers read from .oracle-cache
npm run test:fresh    # empties .oracle-cache first, so every sim answer is enumerated again
npm run build         # ESM + CJS
```

Correctness is checked against `@pkmn/sim` with a fixed seed and forced branches, comparing whole
distributions exactly rather than sampling them — exactly meaning rational against rational, with no
tolerance anywhere. `src/test/golden.test.ts` is the named scenario that whole discipline exists for.

Enumerating the sim is nearly all of the suite's time (a doubles turn: 12 ms to project, 7.6 s to
enumerate), so `src/test/oracle/cache.ts` keeps each enumerated distribution in `.oracle-cache/`, keyed on
the scenario handed to the sim, the oracle and probability sources, the data of any mod registered
through `modded`, and the installed `@pkmn` versions. A change to any of those misses the cache. The
projector side is never cached. `PROJECTOR_ORACLE_CACHE=off` bypasses it without emptying it.

## Design docs

Background, not required reading to use the library.

| | |
| --- | --- |
| [`docs/SCOPE.md`](docs/SCOPE.md) | what v1 is, what it is not, and every default |
| [`docs/MILESTONE-1.md`](docs/MILESTONE-1.md) | the work sequence to the first oracle-exact turn |
| [`docs/FINDINGS.md`](docs/FINDINGS.md) | bugs, traps, measurements and rejected designs |
| [`docs/RULES.md`](docs/RULES.md) | the disciplines that made the difference |
| [`docs/INHERITANCE.md`](docs/INHERITANCE.md) | what came over from `dmg`, the frozen predecessor, and what did not |
