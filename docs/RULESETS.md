# Rulesets — one base, layers on top

**Proposed 2026-11-28. R1 is built (2026-11-28) and R2 is built (2026-12-17), see Phases; R3 and R4 are not.** How the projector should tell one ruleset from another: Champions,
older generations, and rom hacks such as Radical Red. Today it uses `if` statements that read the dex's mod
id or `gen.num`. This replaces them with layered data, aligned with how `pokemon-draftzone-server` already
describes rulesets, so the server can eventually tell the projector how to behave.

Out of scope, by decision: content that needs a hook point the engine does not have. A layer can add or change
entries using the hooks that exist; a new hook point is a core change.

## What the server already decides

`src/core/data/rulesets/rulesets.ts` defines `class Ruleset extends Generation`. It adds:

- `name`: a `RulesetId` such as `Champions MC`, `Gen9 NatDex`, `ZA NatDex` or `radicalred`;
- a dex with its mods: the Champions regulations (`championsrega` to `championsregd`), `championsnatdex`,
  `gen9legends`, and full `@pkmn` mods for Radical Red and Insurgance;
- an `exists` filter for which species, moves and items are legal;
- `statSystem` (`evs` or `statPoints`, from `@pdz/sets`), plus `restriction` and `isNatDex`.

`Format` (`src/core/data/formats/formats.ts`) is separate. It sets the level (100, 50, 5), how many come, and
whether the game is doubles.

**The stat system is input conversion, not a mechanic.** The projector's `championsStat`
(`base + points + 20`) gives exactly the standard formula at level 50, with stat points converted to EVs by
`@pdz/sets`' `toEv` and IVs of 31. That held on 78,840 checks: every gen 9 species, three natures, and five
point values per stat. So stats need no Champions branch. The spec takes points plus the stat system, converts
them once, and runs the standard formula. Level likewise belongs to the format, not to Champions.

## What the projector does today

- **Rules from the dex's mod id.** `rulesOf` returns `champions` when the mod id starts with `champions`.
  There are 14 `playsChampions` branches: paralysis 1/8, sleep `[2, 3, 3]`, freeze 3 turns that thaws 1 in 4
  and counts down, max PP, Unseen Fist for a quarter, no terastallization, Fake Out and First Impression only
  on the first turn out, default level 50, and the stat formula.
- **21 generation checks**, each a hidden rule:
  - Snow Warning sets snow from gen 9.
  - Soul Dew boosts Dragon and Psychic moves from gen 7, and boosts stats before that.
  - A move's ignored abilities don't include its user's own from gen 8.
  - Toxic never misses for a Poison user from gen 8.
  - Defiant reacts to a foe that already fainted only before gen 6.
  - Facade ignores the burn penalty from gen 6.
  - Weather updates when it upkeeps from gen 7.
  - The turn re-sorts by current speed from gen 8.
  - Drain rounds from gen 5.
  - The crit table and the multi-hit spread each have their own versions.
  - Type immunities, such as Electric not being paralysed, apply from a generation.
- **Fixed global tables.** `ABILITIES`, `ITEMS`, `CONDITIONS`, `PERFORMED`, `POWERS`, `MODIFIES` and `TRIES`
  are the same for every battle, so a rom hack's abilities can only be added by editing source.
- **Fixed ids in the engine.** `scope.ts` checks Gravity, Levitate, Air Balloon, Klutz, Magic Room,
  Neutralizing Gas and others by name. These are the 14 `governedBy` entries.

## The design

### A ruleset is a stack of layers

```ts
type Layer = {
  readonly id: string;
  readonly knobs?: Partial<Knobs>;
  readonly abilities?: Patch;
  readonly items?: Patch;
  readonly conditions?: Patch;
  readonly moves?: MovePatch;
};

type Patch = {readonly [id: string]: Participation | {readonly inherit: true} & Participation | null};
```

`Mechanics` is the resolved stack, for example `[gen9, champions, championsRegC]` or `[gen9, radicalRed]`.
A later layer wins:

- An entry replaces the earlier one.
- `{inherit: true, ...}` extends the earlier entry, the way Showdown's mods do.
- `null` removes an entry, so it refuses again.

Knobs merge field by field. The typed `FIELDS` registry checks every layer's entries at compile time, as it
does the base tables now.

### Knobs replace every branch

`Knobs` is one record with a value for every rule the engine reads. The gen 9 layer sets all of them, and
other layers override a few. Each `gen.num` threshold becomes a named knob, so the engine never asks which
generation it is, only what the rule is:

| knob | gen 9 | Champions | today's branch |
| --- | --- | --- | --- |
| `fullParalysis` | `[1, 4]` | `[1, 8]` | `conditions.ts` |
| `sleepTurns` | `[2, 3, 4]` | `[2, 3, 3]` | `status.ts` |
| `freeze` | thaws 1 in 5 | 3 turns, thaws 1 in 4, counts down | `conditions.ts`, `status.ts` |
| `maxPP` | ×8/5 | `(min(pp, 20) / 5 + 1) × 4` | `rules.ts` |
| `unseenFist` | `whole` | `quarter` | `abilities.ts` |
| `terastallizes` | yes | no | `resolve.ts` |
| `firstTurnOnly` | none | Fake Out, First Impression | `rules.ts` |
| `snowWarning` | `snowscape` | | `abilities.ts` (gen ≥ 9) |
| `soulDew` | boosts moves | | `items.ts` (gen ≥ 7) |
| `ownAbilityKept` | yes | | `scope.ts` (gen ≥ 8) |
| `toxicSure` | yes | | `accuracy.ts` (gen ≥ 8) |
| `defiantOnFallenFoe` | no | | `boosts.ts` (gen < 6) |
| `facadeIgnoresBurn` | yes | | `power.ts` (gen ≥ 6) |
| `weatherUpdates` | yes | | `residual.ts` (gen ≥ 7) |
| `dynamicSpeed` | yes | | `turn.ts` (gen ≥ 8) |
| `drainRounds` | yes | | `self.ts` (gen > 4) |
| `critTable`, `multiHitSpread` | gen 9 tables | | `crit.ts`, `hits.ts` |
| `typeImmunities` | gen 9 table | | `status.ts` (`since`) |

Mechanics a dex already carries stay in the dex. The mod data supplies the type chart, base stats and move
power, and a mod that changes them still works with no code.

### The battle carries its mechanics

- `BattleBuild` gains `mechanics`. `resolve()` builds it, and every table lookup and knob read goes through it:
  `tableFor(site)` becomes `tableFor(battle.build.mechanics, site)`.
- The spec can name its layers. Left out, they're inferred from the generation: the gen number picks the gen
  layer, and the dex's mod id maps to a layer, as today but in one place.
- Stats: the spec carries `statSystem`, and points convert once through `@pdz/sets`. Level comes from the spec,
  which the format will fill.

### Lining up with the server

The server's `Ruleset` is already a `Generation`, so it can be passed in as the spec's generation today. The
remaining step is to give each server ruleset its projector layers:

| server ruleset | projector layers |
| --- | --- |
| Champions MA to MD | `gen9`, `champions`, regulation data from the dex |
| Champions NatDex | `gen9`, `champions` |
| Gen9 NatDex, Paldea Dex, ZA NatDex, CAP Gen 9 | `gen9` (the dex supplies legality and Z-A stats) |
| Gen8 NatDex, Sword/Shield, Galar Dex | `gen8` |
| Generation 7 down to 1 | `gen7` … `gen1`, refused until each layer is built and proved |
| Radical Red, Insurgance | `gen9` plus a layer of that game's abilities, items and moves |

The simplest join is a `mechanics: readonly string[]` on each server ruleset entry, which the projector
resolves. A server ruleset with no layer list makes the projector refuse; it doesn't guess.

### Rom hacks and plugins

A rom hack layer is what the fan-game case looks like with existing hooks. For example, Radical Red's
Blazing Soul is `{priority: …}` and Blubber Defense is `{foeModifyDamage: …}`. The server already holds full
`@pkmn` mods for Radical Red and Insurgance, including handlers, so **the oracle can check a rom hack layer
against the sim with that mod registered**, the same way `champions.test.ts` checks Champions. The census
then reports, per layer, what the mod's handlers claim against what the layer declares.

A layer with no sim mod behind it has nothing to verify against. Until a consumer needs one, those layers
aren't supported.

## Phases

1. **R1 — knobs.** Add `Mechanics` to `BattleBuild`, with the `gen9` and `champions` layers holding knobs only.
   Turn every `playsChampions` and `gen.num` branch into a knob read, and delete `rulesOf`. Stats go through
   `statSystem` and the standard formula; delete `championsStat`.
   *Must prove:* the whole suite and `champions.test.ts` unchanged, and a test that rebuilds Champions as a
   layer with no engine change.
   *As built:* `src/mechanics/layers.ts` holds `Knobs`, the generation layers and the `champions` layer.
   `BattleBuild.mechanics` carries the resolved stack. The spec may name it (`mechanics`) and override the stat
   system (`statSystem`); otherwise it's inferred from the dex. No `playsChampions`, `rulesOf`,
   `championsStat` or `gen.num` branch is left in the engine. Stats convert through `@pdz/sets` and run the
   standard formula, at the layer's `statsAtLevel` (50 under Champions, where level doesn't enter the stat).
   Generation layers exist for gen 9 and, because `souldew.test.ts` already proves single hits there, for
   gens 7 and 6, holding exactly what the old thresholds gave. Any other generation refuses. One behaviour
   change: terastallizing before gen 9 now refuses; the old code allowed it.
2. **R2 — layered tables.** The current tables become the `gen9` layer's patches. Lookups resolve through the
   battle's stack with `inherit` and `null`. The census and the coverage report run per stack.
   *Must prove:* a layer that adds an ability, one that extends one with `inherit`, and one that removes one,
   each against the sim with a matching test mod.
   *As built:* `Mechanics` carries `tables` (abilities, items, conditions) and `moves` (performed, powers,
   modifies, tries), read through `tablesOf(state)` and `movesOf(state)`; nothing in the engine imports a
   global table any more. The stack is assembled in `src/spec/mechanics.ts`, beside the rest of the
   defaulting, so `mechanics/` reads tables without importing `turn/`. The existing tables are the base every
   generation layer starts from. A layer's patch replaces an entry, extends it with `{inherit: true, …}`
   (refused if no earlier layer has it), or removes it with `null`; move tables take the same patches, with
   `inherit` only on object entries. A spec may name a layer by id or pass a `Layer` object (tests do);
   stacks of ids are resolved once and cached. `src/test/layered.test.ts` proves add, extend, replace and
   remove against three sim mods, each with a deliberate break. The census (`src/test/census.ts`) takes a
   `Stack` of layers plus the sim dex it is checked against; `census.test.ts` runs every hook for gen 9 and
   Champions, and `npm run todo -- --stack=gen9,champions` reports a stack.
3. **R3 — fixed ids out of the engine.** Each `governedBy` entry becomes a field the scope helpers read
   (`levitates`, `groundsEveryone`, `ignoresItems`, `suppressesAbilities`, `swapsDefences`, …), so a layer can
   give those behaviours to new entries.
4. **R4 — the server join.** `mechanics` on the server's rulesets, and a first rom hack layer (Radical Red),
   proved against its own mod.

Build R1 and R2 before S3. Every switching phase adds branches, and S3 to S5 lean on the scope rules that R3
rewrites, so R3 can come between switching phases.

## Decisions (2026-11-28)

- **`@pdz/sets` is a peer dependency** (and a dev dependency for the tests), so the server's pinned copy is the
  only one. Only the stat systems are used at first. The projector keeps its own sim-checked stat formula.
- **The projector owns its layers** and the map from a server `RulesetId` to them. The server doesn't need to
  know projector internals.
- **Older generations are built as they're proved.** R1 keeps only the gen 9 values in code, and a generation
  with no layer refuses. The thresholds the old branches encoded are kept in the knob table above, for whoever
  builds those layers.
