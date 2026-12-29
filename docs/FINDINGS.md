# Findings

Expensive knowledge, mostly from `dmg`, the frozen predecessor. Everything here was measured or
reproduced, not reasoned about.

## Still open

Everything below this section is written the same way whether it was closed years ago or is live
today, so this is the index of the ones that are still live. Nothing here is a wrong answer — each is
either a refusal that is wider than it needs to be, or a property the suite cannot currently prove.

| | |
| --- | --- |
| **23 entries refuse a hook they have not been reviewed for.** `npm run todo` prints the live list with the hooks each one holds back; it is the only place that list exists. | — |
| **Choice Band, Specs and Scarf leave no `choicelock`.** The turn's answer is right and the resulting state is one the sim would never produce, so turn two would allow a move the sim forbids. Pinned by a characterization scenario rather than hidden. | [§](#three-choice-items-answer-with-a-state-the-sim-does-not-agree-with) |
| **Thirteen supported entries have no scenario that settles them** — five items gen 9 does not have, two entry abilities the oracle cannot isolate, two multi-hit items past the leaf budget, one sleep immunity nothing can trigger, and the three above. `npm run todo` prints them. | — |
| **Protect refuses more than it should.** It declines a Pokémon's own self-boost while it carries a standing Protect. Nothing in a normal turn produces that state, but a hand-built one can. | `COVERAGE.md` |
| **Tera STAB is answered but never checked.** The oracle cannot set up a terastallised Pokemon, so no scenario has compared a Tera turn. The base-power floor and Stellar refuse; plain Tera STAB still answers unverified. | [§](#terastallisation-is-answered-but-cannot-be-checked) |
| **Nothing can tell `onDamagingHitOrder` apart.** Every punisher is a fixed fraction of max HP today, so the sum is order-independent and a passing suite proves nothing about the order. | [§](#ondamaginghitorder-is-an-order-not-a-priority-and-nothing-can-currently-tell) |
| **The pre-merge key inside a hit stays sound only by construction.** Anything added to the hit whose effect is not derivable from the key has to extend the key, or outcomes disappear silently. | [§](#the-pre-merge-key-inside-a-hit-has-to-be-a-full-key) |
| **The census cannot see a mechanic with no handler.** Air Balloon, Magic Room and Wonder Room reach the battle through something other than a hook, and no signature scan will ever find that class. | [§](#a-silent-wrong-answer-the-census-structurally-cannot-see-air-balloon) |

## Measured in this repo

### Umbrellas, Substitutes and a user that changes type (2026-12-29)

Measured against `@pkmn/sim` 0.11.3 by the random sweep, which now draws both.

- A Utility Umbrella is read per Pokemon: Fire and Water boosts ask the target, Hydro Steam's boost asks the user, and
  Protosynthesis, Harvest and a primal weather's block ask the field, so no umbrella changes them.
- A Substitute takes the roll with the real type matchup, even over Disguise or Ice Face, and eats no resist berry. Nothing
  that follows a hit happens to its holder when the last hit struck the Substitute.
- Synchronoise compares types after Protean or Libero has changed the user's, where Burn Up and Double Shock look before.
- A `@pkmn` update empties the oracle cache. The next full run takes about 13 minutes, the ones after it about 90 seconds.

### One seam covers every random decision the sim makes

Measured 2026-09-09 against `@pkmn/sim` 0.10.11. `battle.prng` is the only interception point
needed: `battle.random`, `battle.randomChance` and `battle.sample` all delegate to it,
`battle.randomizer` — the damage roll — is `this.random(16)` underneath, and `speedSort` reaches it
through `prng.shuffle`. Nothing in `sim/` or `data/` calls the un-enumerable no-argument `random()`.

Override the *high-level* methods, not just `random`. `PRNG.randomChance(n, d)` is implemented as
`random(d) < n` and `shuffle` as n−1 calls to `random`, so intercepting only `random` turns a 1-in-24
crit into a 24-way branch instead of a 2-way one and throws away the weights the sim handed you.
Intercepting the arguments is what makes every branch weight derived rather than hand-written.

### The sim re-breaks a speed tie at every sort, not once per turn

One turn of a Blissey mirror — both sides using Tackle, speeds equal — consumes **17** random
decisions, of which **11 are speed-tie shuffles**: two over the action queue (`BattleQueue.sort`, at
`commitChoices` and again at `runAction`) and nine over the tied actives (`Battle.eachEvent`,
two of them inside `hitStepMoveHitLoop` per move). Only six are mechanical — accuracy, crit and
damage roll per side.

Enumerating them all is 2^11 tie branches multiplied by the mechanical axes: over two million leaves
for one turn. Flipping any single shuffle in that scenario reaches the *same* resulting state, but
that is **symmetry, not irrelevance** — the two sides are identical, so their order cannot matter.
It is not evidence that tie order is ignorable in general, and taking it as such would be the
`heatproof` mistake: a conclusion drawn from the one case that could not have shown otherwise.

The oracle therefore takes an explicit tie policy — `branch` (exact, the default) or `pin` (one tie
ordering) — and the distribution records which was used, so a conditional answer can never be
mistaken for an exact one. The v1 golden scenario should have distinct speeds.

What tells the sorts apart is structure, not a stack trace: the action queue holds objects carrying
`choice`, `eachEvent` sorts Pokemon, and `runEvent` sorts listeners carrying `effect`.

### `gen9customgame` does not do the cartridge's integer math

Measured 2026-09-09. A format can override `Battle.trunc`, and **`gen9customgame` is the only gen 9
format that does** — it sets `battle.trunc = Math.trunc`, which drops the unsigned-32-bit wrap that
`ModdedDex.trunc` applies and, through `!this.battle.format.battle?.trunc` in `getStat`, also disables
the 10000 speed cap. `gen9ou`, `gen9anythinggoes`, `gen9vgc2024regg` and `gen9randombattle` all carry
no `format.battle` at all and get the cartridge math.

It is observable. Under Trick Room a 320-Speed Pokemon reads **9680** in custom game and **1488** in
every real format, because `trunc(9680, 13)` wraps. The oracle defaulted to custom game and was
therefore measuring arithmetic no competitive battle uses; it now defaults to `gen9anythinggoes`,
which still skips team validation — `new Battle()` does not run the validator — so arbitrary sets and
movesets keep working. Switching the default changed no existing expectation.

The general lesson is worse than the specific bug: **the format, not just the generation, can change
the arithmetic.** Anything ported from `sim/` by reading the source has to be checked against a battle
in the format the answer is meant for.

### An accuracy check happens even at 100% accuracy

The sim calls `randomChance(100, 100)`. Pruning zero-weight outcomes is what stops that becoming a
branch — worth doing generally rather than as a special case for accuracy.

### Accuracy is not capped at 100, and the roll copes where a naive branch does not

Measured 2026-09-09. `hitStepAccuracy` applies the boost table without a ceiling: a 100%-accuracy move
at +1 accuracy becomes `trunc(100 × 4 / 3)` = 133, and Gravity puts an 80%-accuracy move at 134. The
sim then calls `randomChance(134, 100)`, which is `random(100) < 134` — always true, no error.

Two places assumed otherwise. The oracle's `outcomes()` **threw** on a chance decision whose numerator
exceeded its denominator, so any scenario with a raised accuracy or Gravity in it could not be
enumerated at all; it now clamps into `[0, denominator]`, which is exactly what `random(d) < n`
already does. And a branch built directly from the number underflows to a negative weight. Clamp at
the point where the branch is built, not by capping the accuracy itself — the raw value is what the
sim's decision log carries, and comparing against it is how the projector is checked.

### The gen 9 accuracy participants are a list of nineteen, and it is short enough to hold

Enumerated 2026-09-09 over the whole gen 9 dex, by scanning for `onModifyAccuracy`,
`onSourceModifyAccuracy`, `onAnyModifyAccuracy`, `onAccuracy`, `onSourceAccuracy`, `onAnyAccuracy`,
`onModifyBoost` and `onAnyModifyBoost`:

| | |
| --- | --- |
| abilities | Compound Eyes, Hustle, No Guard, Sand Veil, Snow Cloak, Tangled Feet, Unaware, Victory Star, Wonder Skin |
| items | Bright Powder, Lax Incense, Wide Lens, Zoom Lens |
| conditions | Gravity, Foresight, Miracle Eye, Telekinesis, Lock-On, Micle Berry |
| moves | none |

That census is what makes "reviewed for accuracy" an honest claim rather than a guess, and it is how
Sand Veil, Unaware and Gravity were caught sitting in the inert lists — each had been declared
supported on the strength of having no *speed* hook.

**Zoom Lens is deliberately absent from the table.** It reads `this.queue.willMove(target)` — whether
the target has already acted this turn — which the accuracy step does not have in hand. Refusing it is
correct until the turn loop can answer that; implementing it against a guess is the `heatproof`
mistake.

### `runEvent` applies the accumulated modifier once at the end, after any handler that set the value

A handler returning `chainModify` accumulates into `event.modifier`; a handler returning a number
replaces the relay value outright. The chain is applied **once, after every handler has run**, not
interleaved. So Wonder Skin (priority +10) setting accuracy to 50 is still multiplied by a Bright
Powder chain that runs later, and flushing the modifier before each set — the obvious way to write it —
gives a different answer whenever both are present.

### `onAny*` accuracy handlers reduce to source-side handlers in singles

Victory Star's `onAnyModifyAccuracy` fires when `source.isAlly(holder)`, which in singles means the
holder is the attacker. No Guard's `onAnyAccuracy` fires when the holder is either the attacker or the
target. Both are modelled that way. **Neither reduction survives doubles** — an ally's Victory Star is
the whole point of the ability — so this is one of the places the two-participant view has to widen
when spread targeting arrives.

### `-hitcount` reports hits delivered, not hits declared

Measured 2026-09-09, and it bit immediately: forcing the multihit sample to an option that declares
five hits produced `|-hitcount|p2: Blissey|4`, because Blissey fainted on the fourth. The loop breaks
on `targets.every(target => !target?.hp)`, and the protocol reports what happened rather than what was
rolled. Anything comparing a *declared* hit count against the sim has to keep the target alive — a
level-1 attacker is the cheap way — or it is measuring the faint, not the roll.

Two more traps in the same protocol. `-hitcount` is **not emitted at all** for a smart-target move, so
Dragon Darts' two hits leave no hit-count line. And every hit logs **two** `-damage` lines, an absolute
and a percentage, so counting them doubles the answer. Counting the damage-roll decisions — `range`
over 16 — is the measure that holds for all three shapes.

### The hit count is decided before the first crit, but not always by the same number of decisions

The decisions that fix a multihit count are the ones before the first crit check: `sample` over the
20-entry spread table, and for Loaded Dice a further `random(2)`. **Loaded Dice's reroll is a second
decision, and it only happens when the sample came up below four**, so a walk that forces one decision
and lets the rest default gets a badly skewed answer — 4:3/20, 5:17/20 against the true 50/50. The
frontier has to be walked, not indexed.

Surging Strikes shows the other edge: it always crits, so it consumes no crit decision at all and the
first damage roll is the boundary. A stopping rule keyed only on the crit never fires for it.

### Loaded Dice and Skill Link both delete `multiaccuracy`, and that is what makes those moves modellable

Both items' `onModifyMove` removes the per-hit accuracy check outright. So Triple Kick, Triple Axel and
Population Bomb — the only three gen 9 moves that re-roll accuracy per hit — become ordinary fixed-count
moves the moment either one is held. That is the whole reason the hit-count step can refuse
`multiaccuracy` and still answer for real teams.

The gen 9 census is small enough to hold: `multihit: 2` (11 moves), `multihit: 3` (2), `multihit: [2,5]`
(15), `multihit: 3` with multiaccuracy (Triple Kick, Triple Axel), `multihit: 10` with multiaccuracy
(Population Bomb). Only Skill Link, Loaded Dice, Parental Bond, Battle Bond and Beat Up's own
`onModifyMove` touch any of it.

### A blocked crit still consumes a crit roll

Measured 2026-09-09. Shell Armor and Battle Armor do not lower the crit ratio — they answer the
`CriticalHit` event, which runs **after** `randomChance(1, critMult)`. A Night Slash into Shell Armor
consumes an identical `chance 1/8` decision and emits no `-crit`. The projector answers `certain(false)`
and so enumerates one axis fewer than the sim asked for.

That collapse is correct — the branch has no effect on anything — but it is the first place the
projector's axes and the sim's decision log legitimately diverge, and the A2 census check has to allow
for it rather than treat it as a discrepancy. A move that always crits is the opposite case: it
consumes no crit decision at all, so Surging Strikes' first decision after accuracy is the damage roll.

### The crit ladder is a table per generation, and the top step is not always certain

Gen 9 clamps the ratio to `[0, 4]` over `[0, 24, 8, 2, 1]`, so the fourth step is a guaranteed crit.
Gen 6 used `[0, 16, 8, 2, 1]`; gen 5 and earlier clamped to `[0, 5]` over `[0, 16, 8, 4, 3, 2]`, where
**even the top step is only one in two**. Anything that treats "maximum crit ratio" as "always crits"
is a gen 6+ assumption.

Ratio 0 means no crit is possible and no decision is consumed — worth knowing, because `move.critRatio`
defaults to 1 and the sim reads it as `move.critRatio || 0`.

The gen 9 participants are fifteen: Super Luck and Merciless raise the ratio; Battle Armor, Shell Armor,
Disguise, Ice Face and Lucky Chant answer the `CriticalHit` event; Scope Lens, Razor Claw, Leek, Stick
and Lucky Punch are items; Focus Energy, Dragon Cheer and Laser Focus are volatiles. Merciless and Laser
Focus both return 5, which gen 9 clamps to 4 — they are written as guarantees, not as steps.

**Battle Armor and Shell Armor were both sitting in the inert ability list**, declared supported on the
strength of having no speed hook. That is the third time a dex-wide census has caught an inert entry
that mattered — after Sand Veil, Unaware and Gravity for accuracy.

### Applying a volatile gives it state the spec never asked for

Measured 2026-09-09, while widening the oracle to set up volatiles. `addVolatile` seeds `id`, `name`,
`target`, `source` and `sourceSlot` on every volatile, then the condition's `onStart` and its `duration`
add more: Substitute computes `hp` from a quarter of max, Laser Focus carries `duration: 2`, Confusion
carries `time`.

Three different things wearing the same shape:

| | |
| --- | --- |
| `id`, `name`, `target`, `source`, `sourceSlot`, `sourceEffect` | identity and provenance — cannot vary independently of the volatile, so the snapshot drops them |
| `duration`, `time` | genuine varying state a turn ticks down; the spec must say what it is |
| Substitute's `hp` | genuine varying state the sim *computes* on application |

The last two look identical from outside and that is the trap: a scenario asking for `substitute` gets
one whose hp the spec never chose, and a correspondence check quietly compares a projector volatile
holding `{}` against a sim volatile holding `{hp: 162}`. **The oracle therefore refuses any volatile
whose applied state carries a key the spec did not set**, naming the key. `substitute` now has to be
written `{id: 'substitute', state: {hp: 162}}` and Laser Focus `{state: {duration: 2}}`, which is the
spec saying what it means rather than inheriting whatever the sim felt like computing.

That refusal is what makes the volatile vocabulary honest as it grows: every new volatile with state
fails loudly on first use until someone decides what the spec should say.

### A volatile that remembers who applied it cannot be set up at all

Twenty-one gen 9 conditions read `effectState.source` or `effectState.target` in a handler — Attract,
Lock-On, Yawn, Imprison, Partially Trapped, Follow Me, Rage Powder, Octolock, Sky Drop, Syrup Bomb,
Uproar, Wish, Counter, Mirror Coat, Magic Coat, Snatch, Spotlight, and the screens. A scenario has no
way to say *who* applied one, so the oracle refuses them rather than applying one with an arbitrary
source and letting the difference show up as a wrong answer three steps later.

`addVolatile` defaults its source to the Pokemon itself and always writes `target`, so **a runtime check
cannot tell these apart** — the discriminator is whether a handler reads the stored value, which is a
property of the source text. The list is therefore checked by a test that re-derives it from the dex on
every run, rather than remembered.

*Checked and not a problem:* `addSideCondition(name, 'debug')` looked like it was passing a string where
a Pokemon belongs, but `'debug'` lands in the `sourceEffect` slot — the source resolves to the side's
own active, and Reflect gets its correct duration of 5.

### A damage comparison at low level passes without proving anything

Measured 2026-09-10, and it is the most useful thing the perturbation discipline has caught here. The
damage harness first ran with level-5 attackers so nothing would faint. Every one of 44 comparisons
passed — and so did a perturbation that made Guts fire unconditionally, because at that level the whole
move dealt 2 damage and a 1.5× attack multiplier **truncated away entirely**.

`trunc(trunc(trunc(trunc(2L/5 + 2) × P × A) / D) / 50)` divides by 50 near the end, so at low level the
result is 0 or 1 before the `+2`, and multipliers on `A` vanish. A damage test is only a test if the
numbers are big enough to carry a modifier. The harness now asserts that the largest projected damage in
every scenario **exceeds 20**, which is what turned four silently-passing scenarios into failures.

The same rule bit twice more: making the target survive is not enough. It has to survive while taking
enough damage to distinguish a 1.5× from a 1.0×, which means investing the attacker and picking moves
with real base power, not Tackle and Water Gun.

### The sim reports damage against max HP, not against what the target had

`|-damage|p2a: Dragonite|92/386` gives remaining and max, not the amount dealt. A harness computing
`max - remaining` is right only when the target started at full, and silently wrong the moment a
scenario sets `hp`. It read 294 where the answer was 8. Take the starting HP from the resolved battle.

Two neighbouring traps: a fainted target is reported as `0 fnt` with no `/max` at all, and both sides'
damage lines appear in one log, so a harness must match the line to the side it means — with a fast
attacker and a slow one, `find` on `|-damage|` alone can pick up the wrong Pokemon entirely.

### Weather modifies a defensive stat, and a source/target flag cannot express that

A field effect is on neither side. Modelling the consultation as a boolean "is this the attacker's"
made Sandstorm's `onModifySpD` resolve to the *foe* variant of the stat hook, so a Rock type's special
defence never rose in sand — the projector answered 126 where the sim dealt 56. Participants need three
roles, not two: attacker, defender and field, with field always modifying whichever stat is being
calculated.

### `onAnyModifyBoost` belongs to accuracy *and* damage

Unaware was implemented for accuracy, where it zeroes the attacker's accuracy boost, and left out of the
damage census because `ModifyBoost` had been filed as an accuracy-only event. But the same event runs
inside `calculateStat`, so Unaware also zeroes the offensive boost the damage formula reads. One handler
name, two steps. Adding it to the damage signature made the census name Unaware immediately.

### A hit-loop test that only reads HP cannot see most of the loop

Measured 2026-09-10. The first version of the hit-loop comparison checked the target's remaining HP
against the sim's, across every crit and roll of every hit. It passed — and so did four perturbations:

| perturbation | why it survived |
| --- | --- |
| never break the loop when the target faints | a further hit on a 0 HP target clamps to 0 anyway, so **HP is identical** — only the delivered hit count differs |
| never consume the Focus Sash | the item was not part of the comparison |
| let Sturdy and Focus Sash fire below full HP | every scenario started at full HP |
| swap Sturdy's and Focus Sash's order | no scenario gave one target both |

The fixes were all in the test: compare `hp:item:lastItem` rather than hp alone, assert the `hits`
marginal for a target that faints partway, and add scenarios that start below full HP and that carry
Sturdy and Focus Sash together. **Reading only the most obvious field is the same mistake as testing at a
level where the arithmetic truncates** — the comparison is only as strong as the narrowest thing it looks
at.

The Sturdy-and-Sash case is worth keeping for its own sake: Sturdy answers first at priority −30 and
leaves the target on 1 HP, so the incoming damage is no longer lethal and the Sash at −40 never fires.
Get the order backwards and the Sash is spent for nothing.

### `setStatus` accepts a condition that does not exist

`pokemon.setStatus('notastatus')` returns true and leaves `pokemon.status` holding the unknown id, so
a read-back check passes. Scenario setup has to ask the generation whether the condition exists before
applying it, or a typo becomes a Pokemon carrying a status nothing implements.

### Recoil and drain read the damage *dealt*, and that is what keeps merging sound

Measured 2026-09-11. `move.totalDamage` accumulates what `Pokemon.damage` actually took off, not what
`getDamage` rolled: an overkill roll against a target on 40 HP contributes 40. Drain is the same — it
heals `round(dealt × d₀/d₁)` from inside `spreadDamage`, after the clamp.

That is load-bearing for this projector, not a detail. Two damage rolls that both leave the target on
0 HP merge into one outcome, and the recoil they owe is equal *because the damage they dealt was
equal*. Damage dealt is recoverable from the state delta — the target's HP before the move minus its
HP after — so the self-effect step needs no carried field, and a field carrying it would be exactly
`dmg`'s worst bug shape: something that drives later evolution while sitting outside the merge key.

**This holds only while nothing else moves the target's HP mid-move.** A Substitute taking the hit, a
Sitrus Berry firing between hits, or drain aimed at a second target all break the derivation, and the
step will need the dealt total threaded through the hit loop as a keyed quantity at that point.

### The move's effects on its user happen in three different places

They read like one step and are not. In order: **drain** fires per hit, inside `spreadDamage`;
**recoil** fires once after the whole hit loop, off the accumulated `move.totalDamage`; **crash**
(`hasCrashDamage`) fires from `MoveFail`, on the branch where the move never connected; and the
**item toll** (Life Orb, Shell Bell) fires last, in `AfterMoveSecondarySelf` back in `useMoveInner`.

The interaction that is easy to get wrong from the outside: **Sheer Force suppresses the whole
`AfterMoveSecondarySelf` step**, not Life Orb specifically. `if (!(move.hasSheerForce &&
pokemon.hasAbility('sheerforce')))` guards the event itself, so anything living there stops. Modelled
as an item rule rather than a step suppression it would be wrong for every other participant in that
event.

`struggleRecoil` is the odd one out again: it goes through `directDamage`, which skips the `Damage`
event entirely, so neither Magic Guard nor Rock Head sees it. Struggle is refused here anyway — its
`onModifyMove` retypes it to `???`, which the damage step does not model.

### Comparing the whole snapshot found four wrong answers the narrow comparison passed

Measured 2026-09-11, on the first turn that resolved both sides. The move-level harness compared
`hp:item:lastItem` for the two actives. The turn-level one compares the **entire** `BattleSnapshot` —
every Pokémon on both teams, pp, boosts, volatiles, status, types, tera, side conditions and field —
with only `turn`, `ended` and `winner` held out, each for a named reason. It immediately caught:

| what the narrow comparison missed | what is true |
| --- | --- |
| a move with no pp left quietly did nothing | the sim **Struggles**, so the projector must refuse |
| a fainted Pokémon stayed `active` | `faintMessages` sets `isActive = false` before the turn ends |
| an unmodelled 10% secondary | it reweighs outcomes without changing the state they key on |
| a crash move whose target was gone crashed | the sim fails on "no target" *before* `MoveFail` runs |

Only the first of those is visible in HP at all, and only in a scenario nobody would think to write.
**A turn-level comparison should read the whole resulting state; the fields are already there.** The
cost is unreadable failures, which is fixed by diffing the flattened snapshots and naming the paths
that differ rather than printing two 4KB strings.

### A move aimed at a Pokémon that has fainted still spends pp, and does nothing else

Three separate facts, each checked against the sim rather than assumed:

`getTarget` does **not** return null for a fainted foe — it falls through to `getRandomTarget`, which
in singles hands back the fainted foe itself. `getMoveTargets` then drops it, leaving `targets` empty,
and `useMoveInner` returns on `if (!targets.length)` — which sits *above* the `MoveFail` call. So
High Jump Kick into a Pokémon that fainted itself the same turn does **not** crash.

PP is already gone by then: `runMove` deducts it before `useMove` is ever called. The Pressure extra
is deducted separately, inside `useMoveInner`, and only for the move's pressure targets.

This is reachable in singles only because a Pokémon can faint *on its own turn* — Life Orb, recoil,
crash or contact punishment — and only when the side has a bench, since a 1v1 KO ends the battle and
cancels what is left of the turn.

### A fainted Pokémon's status is set by the switch request, not by fainting

`faintMessages` clears volatiles, zeroes boosts and sets `isActive = false`, but it never writes
`status`. That happens in `checkFainted()`, which runs when the battle asks the side for a
replacement — so a Pokémon that faints in a 1v1 ends the turn with status `''` while one that faints
with a bench behind it ends with `'fnt'`. Modelling either as the rule is wrong; the comparison
normalises a fainted Pokémon's status on both sides and says so, because the difference is switching,
which v1 does not model.

Neighbouring trap, checked and harmless: `clearVolatile(false)` resets `moveSlots` to
`baseMoveSlots.slice()`, which looks like it restores pp. It does not — the slice copies the array but
shares the slot objects, and `deductPP` mutates the slot, so the deduction survives the faint.

### Label axes convolve across both sides, so `hits` and `crits` become turn-wide

`flatMap` adds numeric label axes when two steps both set them. That is what makes crit counts add
across the hits of one move, and it keeps working when the turn composes two moves: the axes end up
counting the hits and crits of the **turn**, not of a side. That is a sensible marginal and it comes
for free, but it means `marginal(turn, 'crits')` cannot answer "did the attacker crit" — a per-side
question needs per-side axes, which nothing needs yet.

### Contact punishment is a fraction of the *attacker's* max HP, and it fires on the killing blow

Measured 2026-09-11. `roughskin`, `ironbarbs` and `rockyhelmet` all read `source.baseMaxhp` — the
attacker's maximum, not the target's. Reading it off the Pokémon holding the ability is the obvious
mistake and no test of a mirror matchup would catch it.

The `DamagingHit` event runs **even when the hit fainted the target**, which is not obvious from the
event's position in the hit loop. The proof is in the dex rather than the engine: Aftermath's own
handler opens with `if (!target.hp && …)`, which is only reachable because the event fires for a
fainted holder.

Contact itself, in gen 9, is `move.flags['contact']` and one inline exception for Protective Pads.
Long Reach and Punching Glove do not participate in the check at all — they **delete the flag** in
`onModifyMove` before anything reads it. All three are refused here by absence from the tables, so a
team carrying one raises rather than answering as though it made contact.

### `onDamagingHitOrder` is an order, not a priority, and nothing can currently tell

Every other `*Order` field in these tables mirrors a sim `*Priority` and sorts **descending**.
`onDamagingHitOrder` mirrors `order`, which `comparePriority` sorts **ascending** — Rough Skin at 1
answers before Rocky Helmet at 2, and an entry with no order answers last. The field is stored with
the sim's own numbers and sorted ascending, which is inconsistent with its neighbours and correct
against the sim; correspondence with the sim is the more useful of the two.

**No scenario here distinguishes the order, and that is recorded rather than papered over.** Every
punisher currently subtracts a fixed fraction of the attacker's maximum HP, and the only nonlinearity
is the clamp at zero, so the sum is order-independent. It becomes observable when a punisher does
something other than damage — Static's paralysis, a Weakness Policy's boost — and those are refused
today. Do not read the passing suite as evidence the ordering is right.

### The pre-merge key inside a hit has to be a *full* key

`oneHit` collapses the 16 damage rolls into distinct outcomes with a short string key before handing
them to `branch`, which is a real speedup and a live hazard: two genuinely different states sharing a
key are merged onto whichever was seen first, silently. The key is the target's resulting HP plus
whether its item was spent, which stays sound only because everything applied afterwards — drain, then
contact punishment — is a deterministic function of that resulting state. Anything added to the hit
whose effect is **not** derivable from the key has to extend the key, or outcomes disappear with no
error anywhere.

### A silent wrong answer the census structurally cannot see: Air Balloon

Air Balloon was sitting in the supported items list as inert. It grants Ground immunity, and it does
so through `Pokemon#isGrounded` rather than any handler, so every hook signature the census scans for
misses it — exactly the limit already recorded for `heatproof` and for handlers with no hook to be
inert *for*. Earthquake into an Air Balloon returned a damage roll where the sim deals nothing.

It is now marked `unreviewed` for `damage`, `hit` and `damagingHit`, so it refuses instead of
answering. That is the shape of the fix whenever a mechanic is real but unmodelled: refuse for the
hooks it would corrupt, rather than deleting the entry and losing the hooks it genuinely sits out.

### The attacker can now faint in the middle of its own move

The hit loop had one break condition — the target fainting. Contact punishment adds a second: the sim
breaks on `if (!pokemon.hp && targets.length === 1)`, and it increments the hit counter first, so the
hit that killed the attacker still counts as delivered. Without that break a three-hit move lands its
third hit off a fainted attacker, which changes the *target's* HP — so the failure is visible on the
side you would not be watching.

### The census bites across hooks, not just within one

Adding Rock Head for the new `self` hook failed the census for **`hit`** instead: its `onDamage`
matches that signature too, and the entry was silently inert for it. Rock Head's handler only fires
for `effect.id === 'recoil'`, so it genuinely does nothing at the move-damage hook — but the census
cannot read a handler's body, and the fix is the established idiom of declaring the hook with a
handler that answers nothing (`damageTaken: () => null`, as Magic Guard already did).

An entry marked `unreviewed` for a hook is now skipped by that census: it refuses loudly when
consulted, which is the opposite of silently inert, and holding it to the same bar would force a
choice between implementing a mechanic and deleting the entry outright.

### The residual step does not run at all when a replacement is owed

Measured 2026-09-13. `turnLoop` queues one `residual` action behind the moves. `runAction` returns
early the moment any side has a Pokémon to replace, `turnLoop` returns on that, and the queued
residual action is never reached. So a turn where anything fainted ends **before** the weather, the
status chip and the Leftovers — and the turn counter does not move either, because `nextTurn` is
downstream of the same return.

Both halves were wrong here at first, in the way a narrow comparison hides: a burned attacker that
KO'd its target was projected 40 HP lower than the sim had it, and every fainting scenario disagreed
on `turn`. Reading the whole snapshot named both on the first run.

This is also the honest edge of chaining turns without switching. A line that KOs is a line whose
next state needs a replacement sent in, and the projector now leaves the turn where the sim leaves
it rather than inventing the residuals that the replacement would have changed.

### A duration is ticked by the handler slot, not by a separate timer

The sim has no timer step. `fieldEvent('Residual')` gathers handlers with `getKey = 'duration'`,
which means **an effect with a duration is gathered even when it declares no handler at all** —
that is the entire mechanism behind Reflect, Tailwind and Trick Room counting down. The decrement
happens inside the handler loop, and reaching zero calls the effect's `end` and **skips the
callback**: a sandstorm on its last turn subsides without dealing its damage.

The order that tick happens at is the order of the handler slot the effect would have used —
`onFieldResidualOrder` for weather and terrain, `onSideResidualOrder` for a screen, `onResidualOrder`
for a volatile — and an effect that declares none of them ticks last, at the sim's `|| 4294967296`.
`@pkmn/data` keeps every one of those `*Order` and `*SubOrder` fields and the `duration`, so the
whole ordering is read from the generation rather than written down here; only what a handler *does*
is a table entry.

### The same condition is gathered twice, under two different orders

Grassy Terrain is the case that forces the distinction. It is gathered once as a **field** handler at
`onFieldResidualOrder` 27 — that is the tick, and it can end the terrain — and once **per active** at
`onResidualOrder` 5, which is the heal, carrying that Pokémon's speed and no tick at all. Modelling a
condition as a single residual entry gets one of the two wrong.

Weather is the opposite shape: one entry at order 1 that both ticks *and* damages, because the
sim's `onFieldResidual` calls `eachEvent('Weather')` from inside itself. So the damage is not
per-active in the handler list; it is one handler that walks the actives in speed order.

### Residual sub-order only becomes observable when a heal meets a damage

`comparePriority` sorts residuals by order, then speed **descending**, then subOrder **ascending**.
Three of those four keys are easy to get wrong and hard to catch, because almost every residual is a
fixed fraction of one Pokémon's own maximum HP, and a sum of those is order-independent.

Two perturbations that survived a first pass of scenarios, and what it took to make them bite:

- **subOrder** needed Grassy Terrain (5.2, heals) and Black Sludge (5.4, hurts a non-Poison holder)
  on the same Pokémon near full health, where healing into the cap first and then taking the eighth
  is 10 HP away from taking the eighth and then healing.
- **the heal cap** needed a holder within one Leftovers tick of full, rather than the comfortable
  300/651 every other scenario used.

Two perturbations still do not bite, and that is recorded rather than papered over:

- **Reversing residual speed order changes nothing**, for the same reason `onDamagingHitOrder` cannot
  be distinguished: every modelled residual reads only its own holder's HP. Leech Seed, which moves HP
  from one side to the other, is what would make it observable, and it is refused today.
- **Letting a fainted Pokémon take its residuals changes nothing**, because the step does not run at
  all unless everyone is standing, and both the damage and the heal already no-op at zero HP. The
  guard matches the sim (`handler.effectHolder.fainted`, and `getAllActive()` skipping the fainted)
  and is kept for that reason, not because a test holds it.

### `@pkmn/data` keeps residual ordering but drops the initial state a status starts in

`gen.conditions.get('tox')` has `onResidualOrder: 9`, and `gen.items.get('leftovers')` has
`5`/`4` — so the whole residual ordering is data. What is *not* data is that toxic starts at
`stage: 0`: that lives in the condition's `onStart`, which the data layer strips, the same way it
strips `damageTaken` and a sampled secondary's `onHit`.

Before this step the projector left a spec'd status with no state at all and happened to agree with
the sim anyway, because toxic's first residual sets the stage to 1 from either starting point. That
is the shape of a comparison passing for the wrong reason. `resolve` now opens a status in the state
the mechanics table says it starts in, and refuses sleep outright — a slept Pokémon starts in one of
three states and the spec has to say which, rather than being handed a default nobody chose.

The same defaulting closed a second-implementation smell: scenarios were writing
`{id: 'laserfocus', state: {duration: 2}}` by hand because `resolve` did not read `duration` off the
generation. They say `'laserfocus'` now.

The weather immunities landed in the same table as the status immunities, because the sim keeps them
in the same place: `damageTaken` on the type chart carries `brn: 3` next to `sandstorm: 3`. That table
had been written down rather than derived, so it is now scanned out of the sim by a test — which also
covers the status half that `src/turn/secondary.ts` has been relying on since C2.7.

### Pressure reads a list the sim keeps separately from the target

Measured 2026-09-13. `getMoveTargets` returns `{targets, pressureTargets}`, and the second is not
the first: `foeSide` pressures **nobody** (Spikes, Stealth Rock), the `mustpressure` flag pressures
**every foe regardless** — which is how Stealth Rock still costs two pp against Pressure — and a
field move (`all`) pressures **both sides**, so Trick Room into Pressure costs two.

Pressure's own handler then declines an ally: `onDeductPP(target, source) { if (target.isAlly(source)) return; return 1; }`.
Both halves were wrong here. The engine aimed every action at the opposing slot, so Splash charged
two pp against a Pressure holder it never targets; and the table answered `deductPP: () => 1`
unconditionally, so once self-targeting was fixed a Pressure holder charged *itself* for its own
Splash. The first bug hid the second.

### `move.target` is fifteen values, and singles collapses six of them onto one Pokémon

`normal`, `adjacentFoe`, `any`, `randomNormal`, `allAdjacentFoes` and `allAdjacent` all resolve to
the single opposing active, which is why a spread move needs no spread machinery in singles. `self`,
`allies` and `adjacentAllyOrSelf` resolve to the user. That leaves three genuine non-Pokémon targets
— `allySide`, `foeSide` and `all` — and three that singles cannot answer: `adjacentAlly` (there is no
ally), `allyTeam` (a whole party, not a side) and `scripted` (whoever last hit the user).

The classification is a table the dex is scanned against, so a generation that adds a target value
fails the test rather than falling into a default.

### The target is derived, not defaulted, and that costs one B3 property

`resolve` used to write `{side: opposing, position}` onto every action. That made "a sparse spec and
a spec writing every default out resolve to equal battles" true for the target field — and it was
true of a *wrong* value. The target is now derived from `move.target` at use time and the action
carries only what the caller explicitly named, so there is no longer a default to write out. The B3
equality test holds for every other field and the spec's `target` became an assertion rather than a
default: naming the slot the move actually aims at is accepted, naming any other refuses, and naming
one at all for a side- or field-targeting move refuses.

### Eighteen damaging moves carry their own `onBasePower`, and every one was a silent wrong answer

Found 2026-09-13 while checking whether Expanding Force's retargeting mattered. `VARIABLE_POWER` was
derived by scanning for `basePowerCallback`, which is the shape Gyro Ball and Low Kick use. It is not
the shape Facade uses: eighteen moves declare a plain `basePower` and then modify it in their own
`onBasePower`, which `@pkmn/data` strips. Facade with a burn, Brine below half, Venoshock into
poison, Knock Off against an item, Solar Beam in rain, Psyblade on Electric Terrain, Barb Barrage,
Gravapple, Misty Explosion, Retaliate, Lash Out, Collision Course, Electro Drift, the Fusion pair and
Solar Blade — all answered a plausible number with the multiplier missing.

The derivation now scans `basePowerCallback !== undefined || onBasePower !== undefined` and the list
went from 53 to 71. Nothing in the suite used any of the eighteen, which is exactly why it survived:
a refusal list derived by too narrow a scan looks identical to a correct one until someone picks the
move.

### Three moves work out what they aim at

`curse` (Ghost or not), `expandingforce` (a spread move on Psychic Terrain) and `terastarstorm`
(Terapagos-Stellar) assign `move.target` inside `onModifyMove`. In singles the retarget itself is
invisible — `allAdjacentFoes` and `normal` reach the same Pokémon — but the class is the same as
`RANDOM_RESOLUTION`, and Curse genuinely resolves into two different moves. They are refused by name
against a dex scan, the same way Fickle Beam and Shell Side Arm are.

### The whole class, swept: 56 of 209 gen 9 moves were answered with their own behaviour missing

Measured 2026-09-13, after the third instance of the same shape turned up by accident. The scan is
the obvious one nobody had run: **every gen 9 move that carries a handler function of its own**, put
through `executeMove`, counting how many come back with an answer instead of a refusal.

209 of 685 gen 9 moves carry at least one own handler. **56 of them were answered.** Only four of
those were legitimate — Splash and Celebrate, whose handlers print a message, and High Jump Kick and
Supercell Slam, whose `onMoveFail` is the crash damage `selfEffects` already reads. The other 52 were
silently wrong, and the list is not obscure:

| what was missing | moves |
| --- | --- |
| the type chart is overridden | Freeze-Dry, Flying Press |
| the move's own type changes | Weather Ball, Terrain Pulse, Judgment, Revelation Dance, Ivy Cudgel, Raging Bull |
| accuracy becomes perfect in weather | Blizzard, Thunder, Sandsear Storm, Wild Bolt Storm |
| the target's item is taken or eaten | Thief, Covet, Bug Bite, Pluck, Incinerate |
| damage is capped at one hp | False Swipe |
| the move fails unless a condition holds | Sucker Punch, Thunderclap, Belch, Last Resort, Poltergeist, First Impression, Dream Eater, Aurora Veil, Steel Roller |
| it takes two turns | Fly, Dig, Dive, Bounce, Phantom Force, Shadow Force, Meteor Beam, Electro Shot, Freeze Shock, Ice Burn |
| screens, hazards or terrain are removed | Brick Break, Psychic Fangs, Ice Spinner, Mortal Spin, Rapid Spin |
| boosts are reset, or a forme changes | Clear Smog, Fell Stinger, Order Up, Relic Song |
| damage is delayed a turn | Future Sight, Doom Desire |

Each of these had been reachable since the day the move was accepted. Nothing failed, nothing warned:
`@pkmn/data` strips handler functions, the engine reads the declared fields, and a move whose
behaviour lives only in code looks identical to one that has none.

**The fix is one list and one invariant**, not ten more scans. `SCRIPTED` in `src/turn/variant.ts`
names all 205 (209 minus the four the engine reads), derived from the dex by a test, and
`resolvedMoves` refuses on it. `src/turn/scripted.test.ts` then asserts the property directly rather
than trusting the list: it runs every handler-carrying move through `executeMove` and requires that
the only ones answered are the four. That is stronger than a list comparison, because it fails if a
*different* refusal is ever relaxed out from under one of them.

The three lists that found individual instances — `RETARGETING`, `PRIORITY_SHIFTING` and the eighteen
added to `VARIABLE_POWER` — are now subsumed by it and kept anyway, because a specific refusal message
is worth more to a caller than a general one. `SCRIPTED_SETTING` was deleted outright, being nothing
but a two-entry subset.

*What this does not cover, and is the same shape one level down:* an **ability**, **item** or
**condition** whose behaviour lives in a handler no hook signature scans. The census catches those
only where a signature names the handler, which is why Air Balloon, Magic Room, Wonder Room and
`heatproof` all got through. The move half is now closed by construction; the participant half still
depends on the signature list being right.

### Grassy Glide is the priority instance of the same silent wrong answer

Found 2026-09-13 while answering a question about how ordering works. `movePriority` read
`move.priority` off the generation, which is the right source for every move but one: Grassy Glide
carries an `onModifyPriority` that adds 1 on Grassy Terrain, and `@pkmn/data` strips it, so the data
reports `0`. Measured against the oracle, Rillaboom was ordered second and took a Dragon Claw it
should never have been around for — 221 hp projected where the sim has 341.

It is the only move in gen 9 with either `onModifyPriority` or `onFractionalPriority`, and it is
refused by name against a scan for both, the same way `RETARGETING` and `RANDOM_RESOLUTION` are. The
refusal fires unconditionally rather than only on Grassy Terrain, matching how Fickle Beam is handled:
a move that works something out for itself is outside the supported class wherever it is used.

The pattern is now three deep — `onBasePower`, `onModifyPriority`, `onModifyMove` rewriting a target —
and it has one shape: **a move whose own handler modifies a value the engine otherwise reads straight
off the data.** Each was invisible until someone scanned for that specific handler name. What would
close the class rather than these three instances is a scan over *every* handler name a move can
carry, checked against the fields the engine reads; that is worth doing before the supported move list
grows.

### Seven supported conditions could stop a move before it was used, and none of them did

The largest silent wrong answer found in this pass. `onBeforeMove` and `onDisableMove` were known to
be unmodelled and were recorded as a limit on *comparison* — scenarios were built so the statused
side had already moved. They are not a comparison limit; they are a live wrong answer, because a spec
can put the status on the side that acts.

Measured on a paralysed Blissey using Splash: the projector answered one state at probability 1.0
where the sim weighs it 0.75. The whole full-paralysis branch was absent. A taunted Pokémon used its
status move anyway, and a `gravity`-flagged move worked under Gravity.

`par`, `slp`, `frz`, `confusion`, `flinch`, `taunt` and `gravity` now refuse instead, each with the
predicate that makes it exact — Taunt only stops a status move, Gravity only a move carrying the
`gravity` flag, freeze only a move without `defrost` — against a scan of every condition in the
tables that declares either handler. Modelling them is the next step; answering them was never an
option.

### Magic Room and Wonder Room are the Air Balloon class again

Both sat in the inert list. Magic Room suppresses items through `Pokemon#ignoringItem`, which no hook
signature can see — the same structural blindness already recorded for Air Balloon's `isGrounded` and
for `heatproof`. Wonder Room swaps Defence and Special Defence in an `onModifyMove`, and the `damage`
signature does not scan `onModifyMove` (the `hits` signature does, filtered to `multihit`). Both are
marked unreviewed for every hook now, so a battle carrying one refuses at the first consult.

### A condition opens on the duration the generation gives it, and nothing a team can carry changes that

`addSideCondition`, `setWeather`, `setTerrain` and `addPseudoWeather` all take `duration` from the
condition and then override it from `durationCallback`. Every callback among the settable conditions
reads exactly one thing — Light Clay, Terrain Extender, Heat Rock, Damp Rock, Smooth Rock, Icy Rock
or the ability Persistent — and none of those is in the tables, so a team that could change a duration
cannot be built. That is asserted by a test rather than left as an argument about what refuses first.

The opening state is shared with `resolve` rather than written twice: one `fresh(gen, id)` decides
what a condition carries when it appears, whether a spec named it or a move set it.

### A second use fails, except for the three rooms, which toggle

`addSideCondition` and `addPseudoWeather` return false when the effect is already there and the
condition declares no restart handler — so a second Reflect fails and the clock it is already on is
**not** reset. The restart handlers that do exist among settable conditions are Trick Room, Magic Room
and Wonder Room, which remove themselves, and Spikes and Toxic Spikes, which count layers in state the
data layer strips. The layered pair is refused; the rooms toggle.

Two perturbations only started biting once a scenario used a *non-default* duration: setting Grassy
Terrain over a fresh Grassy Terrain is indistinguishable from failing, because the duration it would
reset to is the duration it already has.

Whether such a move "landed" is cosmetic here — nothing in the snapshot reads it, and a failed
setting still spends its pp — so the flag is set from the result rather than asserted against the sim.

### pp is deducted *after* the before-move step, so a move full paralysis stops is free

Found 2026-09-14 while modelling `onBeforeMove`. `runMove` runs the `BeforeMove` event, returns early
if anything answers false, and only then calls `deductPP`. The projector spent pp first — `projectTurn`
called `spend` and handed the result to `executeMove` — so every branch would have paid for a move it
never used.

The fix is structural rather than an ordering tweak: **`executeMove` is now `runMove`, not `useMove`.**
It runs the before-move step, spends the pp, and then resolves the move, so no caller can reach the
move without the step that can stop it. `ppCost` moved into `execute.ts` with it. Had the step been
bolted onto `projectTurn` instead, the library's own README example — which calls `executeMove`
directly — would have kept answering a paralysed Pokémon at probability 1.

### `onDisableMove` is a selection rule, and the honest answer to it is a refusal

Taunt, Gravity and Assault Vest do not just stop a move; they take it out of the request. A Pokémon
already taunted when the turn begins could not have *chosen* a status move, and `strictChoices` in the
sim rejects the choice outright — so there is no oracle run to compare a branch against, because the
battle being described cannot exist.

That splits the seven conditions C4 refused into two different shapes. `par`, `slp`, `frz`, `flinch`
and `confusion` are branches and are modelled. Taunt, Gravity and Assault Vest refuse the *declared
action*, the way C4 made `ActionSpec.target` an assertion rather than a default. Taunt's `onBeforeMove`
exists for the doubles case where the Taunt lands first in the same turn, which is out of scope with
doubles.

**The check has to run over every interferer before any branching**, not inside the fold. Handlers are
ordered by `onBeforeMovePriority` and the chain stops at the first one that answers, so a flinched
*and* taunted Pokémon never reaches Taunt (flinch is 8, Taunt is 5) — and the refusal would silently
disappear on exactly the input that needs it most.

### Early Bird is invisible to the census, and it was already in the inert list

The sleep handler is the one that reads it — `if (pokemon.hasAbility('earlybird')) pokemon.statusState.time--`
— so Early Bird itself declares no handler at all, and no signature scan can see that it participates.
It had been sitting in the ability table's neutral list since the beginning, which was correct for
every hook that existed then and would have become a wrong answer the moment sleep was modelled: an
Early Bird sleeper would have woken a turn late.

This is the third instance of the same blindness, after `heatproof` and Air Balloon, and the first
where the *reader* is a condition in the tables rather than the engine. Nothing in the census can find
these; what found this one was porting the handler and reading it line by line.

### Confusion damage is its own formula, and the Damage event still runs

`getConfusionDamage` is not the damage formula with a different move. It reads `calculateStat('atk')`
and `calculateStat('def')` off the confused Pokémon — **boosts and nothing else**, no ability
modifiers, no item, no burn halving, no STAB and no type chart, since the stub it builds is typed
`'???'`. The base is truncated to 16 bits, then the ordinary 16 rolls apply, then a floor of one.

But `this.damage(damage, pokemon, pokemon, activeMove)` does run the `Damage` event with a stub whose
`effectType` is `'Move'`, so **Sturdy and Focus Sash answer it** and Magic Guard does not block it. The
self-hit therefore goes through the same endurance chain a move's damage does. That chain's hook took
a `Move`; it takes `Move | null` now, because the thing dealing this damage is not a move the dex
names, and no participant may be handed a move that is really a stand-in.

The perturbation for that chain is the one that did not bite on the first try, and the reason is worth
keeping: the scenario used a level 1 Deoxys-Attack, whose confusion damage is 4 against 12 hp, so the
Sash it was holding was never in a position to answer anything. **A scenario that cannot reach the
mechanic passes every perturbation of it.** The replacement is a Cyclizar at +6 Attack and −6 Defence,
where the self-hit is fatal from full health and the Sash is the only reason a state survives.

### A volatile can start in more than one state too

C3 made `resolve` refuse a bare `slp`, since sleep opens on one of three counters and the spec has to
say which. Confusion is the same shape — `this.random(2, 6)`, four openings — and was not covered,
because the rule was written for statuses. It is one rule over conditions now.

The oracle is what makes this non-negotiable rather than tidy: `addVolatile('confusion')` rolls the
counter itself, and `scenario.ts`'s read-back check fails on any applied state the spec did not set.
A projector that defaulted the counter would have had no way to build the comparison it needs.

### The tolerance was never needed: both sides of the comparison were already exact

`turnDifference` converted each side's probability to a float and compared within `1e-12`, carried over
from `dmg`, where float accumulation past the exactness horizon made a tolerance necessary. Nothing in
this repo is a float: the projector's weights are `bigint` rationals and the oracle multiplies the
intercepted branch weights as rationals too. Comparing them exactly is a one-line change, and **all
~100 existing scenarios still pass** — so the tolerance had never been hiding anything, and is now gone
rather than left as an invitation.

The failure message improved with it: a wrong screen multiplier reports `a state the sim weighs
161/1280 was projected at 161/480`, which names the factor of 8/3 rather than two decimal expansions
that have to be divided by hand.

### The oracle, not the projector, is what makes a scenario expensive

Measured 2026-09-14 while choosing the golden scenario, and **re-measured the same day** after the first
numbers here did not survive checking. Both scenarios below are the golden pair, differing only in what
p1 does:

| | leaves | oracle | projector | |
| --- | --- | --- | --- | --- |
| Reflect against Body Slam | 3,200 | 1.6 s | 7 ms | the golden scenario |
| Earthquake against Body Slam | 102,400 | 48 s | 46 ms | rejected as golden |

**The oracle is linear in leaves and nothing else.** Cost per run is flat — 0.48 ms and 0.46 ms across a
32x difference in size — and the walk spends 1.01 runs per leaf, so it is already doing the minimum
number of turns the enumeration needs. One extra damaging move multiplied the leaves by 32, and that,
not any inefficiency in the walk, is what a richer scenario costs.

*The corrected claim, and why it matters:* this section first recorded the rejected scenario as 2,048
leaves at ~60 ms per leaf, and blamed a prefix replayed per node. Both halves were wrong — the leaf count
was off by fifty times and runs-per-leaf is 1.01, so there is no replay inflation to blame. The wrong
version pointed at an optimisation that does not exist, and someone acting on it would have spent a
morning removing a cost that was never there. There is in fact **nothing to optimise in the walk**:
branch points live inside `makeChoices`, where nothing outside can snapshot and restore, so the only
lever on oracle time is choosing scenarios with fewer leaves.

The ratio that does hold is the one about the thing being tested: **the projector answers the same turn
two to three orders of magnitude cheaper than enumerating it with the simulator** — 222x on the golden
scenario, 1,045x on the two-attack one — which is the premise of the library, measured rather than
asserted.

### Eighteen moves were answered with their effect on the target silently dropped

Found 2026-09-14 while inventorying coverage, by running every gen 9 move through `executeMove` and
grouping the refusals — the moves that *did not* refuse are what needed checking, and nine of them were
applying no volatile at all. Bind, Fire Spin, Infestation, Magma Storm, Sand Tomb, Thunder Cage,
Whirlpool and Wrap dealt correct damage and left no `partiallytrapped` behind; Smack Down grounded
nothing; Dragon Tail and Circle Throw forced no switch; Scald and its four relatives ignored `thawsTarget`
and Feint ignored `breaksProtect`.

**The hole was in the shape of the check, not in any one move.** `settingOf` refuses a *status* move that
declares any effect field beyond the one it sets, and `selfEffects` refuses the self-directed fields, and
`damage.ts` refuses fixed damage and OHKO — so every field was covered except the ones a **damaging** move
aims at its **target**. `volatileStatus`, `forceSwitch`, `boosts`, `status` and `slotCondition` fell
straight through the middle into the class `FINDINGS.md` already calls the worst: right damage, silently
no effect.

The fix is `carriedToTarget` in `turn/conditions.ts`, refusing unconditionally for what is always applied
and conditionally for the two that only matter against a frozen or protected target — Scald stays
answerable, which it would not be under a blanket refusal. `carried.test.ts` then does the part that
keeps it fixed: it partitions every name in `EFFECT_FIELDS` into consumed, refused-here and
refused-elsewhere and fails if the three do not cover the list, so a field added later is a decision
rather than another silent drop, and it re-derives the eleven affected moves from the dex rather than
listing them.

*The lesson is about the inventory, not the moves.* Counting what a system refuses is easy and reassuring.
The moves worth auditing were the ones that answered.

### "Inert" is an assertion about the engine, not about the mechanic, and eleven of them had expired

Found 2026-09-14, immediately after the dropped-effects sweep above, by asking a different question of
the same corpus: not *what refuses*, but *what is declared to do nothing*. `ABILITIES` and `CONDITIONS`
each carry a `NEUTRAL` list — entries that are supported and deliberately do nothing — and every entry on
it is really the claim "this cannot matter given what the engine does". That claim is true when it is
written and silently expires as the engine grows.

Eleven had expired, all confirmed against the oracle before being touched:

| | |
| --- | --- |
| Protean, Libero | change the user's type before the move, so every hit was missing STAB |
| Water Absorb, Volt Absorb, Flash Fire | immune to a whole type, and were taking full damage from it |
| Synchronize | reflects a status back to the attacker; reflected nothing |
| Serene Grace | doubles a secondary's chance; a modelled mechanic, unmodified |
| Infiltrator | ignores screens; a screen was applied against it |
| Substitute, Protect | a standing one absorbs or blocks the move; both were ignored |
| Psychic Terrain | blocks priority moves; it was supported for damage only |

**The census could not see any of them, and that was the fixable part.** Its signature list named the
handlers each hook is recognised by, and the gaps were exactly these shapes: no signature named
`onTryHit`, `onTryPrimaryHit` or `onHit` at all, `onAfterSetStatus` was absent, and `onModifyMove` was
only ever matched with a `multihit` reads-filter, so a handler editing `secondaries` or setting a type
looked like nothing. Widening the list found the eight abilities **and three conditions the hand probe
had not thought to check** — the detector beat the investigator, which is the whole argument for having
one.

Two entries survived as genuinely unreachable: Oblivious, whose handler fires only for Attract, Captivate
and Taunt, and Own Tempo, whose handler fires only for confusion. Both exemptions are **derived rather
than asserted** — the test scans the dex for every gen 9 move that could confuse, and fails the exemption
the moment any of those moves stops refusing.

*The lesson generalises past this repo.* An inert entry is a dated claim about the surrounding system.
Either record what closes the gate and test that it is still closed, or expect the claim to go stale
without a single test turning red.

### A scenario only proves polarity if the two sides differ in what the hook reads

Found 2026-09-15, while proving that the per-mechanic differential sweep bites. The test the sweep has to
pass is the `heatproof` one: flip a supported entry to read the wrong side and the sweep must fail.
Multiscale was the obvious subject — it reads the *defender's* HP — so its scenario was a full-HP Dragapult
hitting a full-HP Blissey.

**That scenario cannot fail.** Both sides are at full HP, so `defending(view)` and `attacking(view)` return
the same answer to the only question the hook asks, and the flipped entry projects exactly what the correct
one does. The scenario ran green against the sim, covered the entry by every bookkeeping measure, and
proved nothing.

The fix is one field — the attacker starts at 100 HP — and then the flip fails immediately. `sturdy` and
`focussash` had the same shape and got the same field. *The general rule:* a differential scenario must be
**asymmetric in whatever the hook reads**, not merely contain the entry. Sharing a value across the two
sides is the same mistake as probing a type chart with a pairing that is already immune — the case that
could not have shown otherwise.

This is also the answer to why the sweep is worth its 23 seconds. With `victorystar` flipped from
`sourceAccuracy` to `accuracy` — an ability with no prior test anywhere in the repo — the census and the
reachability assertion both still pass, and the sweep fails.

### Levitate was a silent wrong answer, and it is the Air Balloon class one row down

Found 2026-09-15 by the first run of the per-mechanic sweep. Earthquake against a Levitate holder projected
full damage; the sim dealt none. Levitate sat in `ABILITIES` as supported and inert.

**`grounded()` already read Levitate — nothing asked it about a Ground move.** The function is consulted for
terrain, where being off the ground matters for Grassy Terrain's heal and Electric Terrain's boost, and the
ability is named in it. Type immunity, though, is decided in `effectiveness`, which reads only the defender's
*types* — so a Normal-type Blissey with Levitate was Ground-neutral by every check the engine made.

The fix is one clause beside the one that was already there: `effectiveness` refuses a Ground move against an
ungrounded target, exactly as it refuses a type-chart zero. Immunity is out of scope by decision, and this is
the same decision applied to the same question asked a different way.

*Air Balloon is the same mechanic and was already found* — `FINDINGS.md` has a section on it — but it was
closed by marking the item `unreviewed` for three hooks, which fixes the item without fixing the class.
Levitate was one row down in the same table and stayed wrong for as long as Air Balloon had been right.
**Closing a finding at the entry rather than at the mechanism leaves its neighbours open.**

### Three choice items answer with a state the sim does not agree with

Found 2026-09-15 by the same sweep, and **left in place deliberately**. The sim's Choice Band, Specs and Scarf
leave a `choicelock` volatile naming the move that was used; the projector leaves nothing. Within the turn
the answer is right — the damage and speed modifiers are correct — but the *resulting state* is one the sim
would never produce, and `README.md` promises that a result selected out of a projection is projectable
again. On turn two it would allow a move the sim forbids.

Three ways out were weighed and two were rejected:

| | |
| --- | --- |
| mark the items `unreviewed` | violates the table invariant that an entry may not declare a handler for a hook it has marked unreviewed — the modifiers are declared and would become dead code |
| model `choicelock` | the volatile is set from an item handler rather than a move, so `sitesOf` places it nowhere, and the oracle cannot apply it standalone (`addVolatile` needs `battle.activeMove`); three invariant tests would need rework for a subsystem `COVERAGE.md` already schedules as L3 |
| **pin it** | the scenario asserts that the difference is *still there and is still exactly `choicelock`* |

The third is what landed. A characterization test turns red the moment the defect is fixed, which is the
correct signal — *remove the marker* — and it cannot drift into a different, unnoticed difference in the
meantime. `npm run todo` lists it under the scenarios that do not settle their entry.

*Worth noting what missed it:* the census scans handler signatures, and `onModifyMove` is the handler that
sets the lock. `FINDINGS.md` already records that `onModifyMove` was matched only with a `multihit`
reads-filter; widening that list caught eight abilities and three conditions and still did not catch this,
because a handler that *writes* state matches no signature describing what a hook *reads*.

### The generated corpus found seven defects in a day, and two of them were the `heatproof` class

Found 2026-09-15, in the first runs of `generated.test.ts`. R1 draws a whole battle — species, abilities,
items, conditions, field, moves — from the ingredients C1 proved settled, enumerates it exhaustively and
compares it against the sim exactly. **The first eight seeds it drew contained three separate defects**, and
the first four hundred contained seven.

| | |
| --- | --- |
| `overrideDefensiveStat` and `overrideOffensivePokemon` were ignored | Psyshock, Psystrike and Secret Sword hit special defence instead of defence; Foul Play used its own Attack instead of the target's. Fixed, with the raw stat and boost stage taken from the named side and the modifier hooks left keyed to the half — which is what the sim does, and what eight oracle cases had to settle. |
| a fainted Pokémon kept its volatiles and boosts | `faintMessages` clears both. This document already said so, in the section about a fainted Pokémon's *status* — the status half was normalised in the comparison and the other half was left. Now cleared in `withHp`, the one choke point every faint goes through. |
| residuals kept running after a side was wiped out | Showdown stops between residual handlers when the battle ends, so the last Pokémon fainting to chip damage leaves the weather un-ticked. The projector ticked on. Visible only in a 1v1, which is exactly what a generator draws. |
| Gigaton Hammer and Blood Moon left no disabled slot | Both carry `cantusetwice`, and this models no disabled move slot. They refuse. |
| Sunsteel Strike, Moongeist Beam and Photon Geyser ignored nothing | `move.ignoreAbility` was read nowhere. They refuse now — but only when the target's ability actually declares a hook, so the pairing that cannot differ is still answered. |
| Hydro Steam was halved in sun instead of boosted | The exception is in the **weather condition**, not the move, so the strip detector could never see it: `@pkmn/data` leaves Hydro Steam with no handlers at all. |
| **`modifySTAB` and `basePower` were read from both sides** | see below |

*Closed at the mechanism, not the entry.* `weatherModifyDamage` had the same shape — consulted from both
sides — and could not be wrong today because only weather declares it. It takes the same role check, because
the alternative is waiting for the first ability that declares it to be silently wrong.

**The last row is the one that matters.** `stabFor` and `basePowerOf` both iterated every entry the
engagement consulted and called the hook on all of them, with no check on whose entry it was. So a
*defender* holding Adaptability raised the **attacker's** STAB, and a defender holding Technician raised the
attacker's weak move. Two abilities, both in the supported set, both compared against the sim by name in
C1, both wrong.

*C1 could not have found either, and that is not a flaw in C1.* Its Adaptability scenario puts Adaptability
on the attacker and a neutral ability on the defender — which is the right scenario for proving Adaptability
works, and it passes with the bug present. The bug needs Adaptability on the **other** side, which is a
combination, and nobody writes that scenario down because nobody expects it to matter. This is the exact
division `CONSOLIDATION.md` predicted: *named scenarios first so a failure points at a mechanic, generated
ones second so a failure points at a combination.*

**Proven, not asserted:** re-plant the STAB polarity bug and the 263-test per-mechanic sweep passes while the
generated sweep fails on seed 90 — Torterra's Leaf Blade against a Skeledirge that happens to hold
Adaptability.

### A random generator is worth nothing without stratified draws

Found 2026-09-15, immediately after, and it nearly shipped as a generator that tested less than it looked
like it did. The planted STAB bug needs two things at once: Adaptability on the defender, and an attacker
using a move of its own type. Sampling both uniformly out of 45 abilities and 37 moves gives roughly one
seed in eight hundred. **Two hundred random seeds caught it zero times.**

Two changes fixed it, and neither is about running more seeds:

- **Stratify rather than sample.** Each side's ability and item are now indexed by the seed — `seed` for one
  side, `seed * 7` for the other — so 45 consecutive seeds cover all 45 abilities on *each* side instead of
  colliding randomly. The corpus is a covering array, not a lottery.
- **Make the interesting case common.** Half the draws pick the attacker's move from its own types, so STAB
  is present by construction rather than by luck.

With both, 96 seeds cost 18 seconds and catch the defect. *The general lesson:* a generator's value is set
by its coverage per second, and uniform sampling over a product of large pools has almost none. Bias
deliberately toward the combinations a bug would need, and cover the pools rather than sampling them.

*A second thing that bought coverage per second:* three draws in four give one side `Splash`, which drops a
turn from ~1,024 leaves to ~32 and made each seed seven times cheaper. A cross-side bug needs only one
attacking move to show, so nothing was lost. When a side is quiet, its ability, item and conditions are
drawn from the entries that declare no `disables`, so the quiet move is always legal — otherwise the
generator spends its budget producing refusals, which test nothing.

### A new source of priority reopened a closed refusal

Found 2026-09-27, one day after Prankster landed. Psychic Terrain stops a move of positive priority aimed at
a grounded target, and it was held `unreviewed: ['hit']` — which refused every damaging move under it and
was recorded as over-refusing. That refusal was only ever reached on the damaging path. **Prankster gave
status moves priority, and the status path never consulted `hit`**, so a Prankster Growl under Psychic
Terrain dropped the target's Attack where the sim stops the move. Nothing flagged it: the census saw
Psychic Terrain's `onTryHit` as covered by the `hit` reservation, and no scenario put a priority status
move on the terrain.

Found by asking what else reads priority before trusting the new status path, and confirmed against the
oracle before any fix. Closed at the mechanism: `blocksMove` is the `TryHit` step, consulted from the
target and the field at the top of `lands` for any move aimed across sides, with the move's computed
priority — so Prankster, Gale Wings and Triage all reach it. Psychic Terrain declares it and lost its
reservation, which also retired the over-refusal on damaging moves.

*The lesson is about reservations, not Psychic Terrain.* An `unreviewed` hook is only a refusal on the paths
that consult that hook. A new path that reaches the same mechanic without consulting it turns the
reservation into a silent pass. Before opening a path, list the reservations the mechanics it reaches are
held under.

### Terastallisation is answered but cannot be checked

Found 2026-09-27, while reading the sim's base power code. When a terastallised Pokemon uses a move of its
Tera type with base power below 60 (not priority, not multi-hit, and not one of the variable-power moves
based at 0 or 150), the sim raises it to 60, and the projector did not. It could not have been caught: the
oracle refuses to set up a terastallised Pokemon, so no scenario has ever compared a Tera turn. Tera STAB
has been answered without a check the whole time. The floor case now refuses, and so does any damaging move
from a Stellar attacker.

**Closed 2026-12-28.** The oracle can build terastallised battles, so the floor of 60 is answered and compared. A
Stellar attacker is answered in a strike, where its boost is spent after one use, and still refuses in a turn.

### A random sweep found what named cases missed

Found 2026-12-28. `src/strike/sweep.test.ts` draws both Pokemon at random and compares each strike with the sim. The
named fights all passed while these were wrong:

- Water Bubble acted on base power and on final damage. Both halves belong on the attacking stat, one point apart.
  This one was in the shared table, so turns had it too.
- A Ruin ability looked at whoever owned the stat. The sim asks the user, which differs for Foul Play. Also shared.
- Judgment took its type from a Z-Crystal, a Gem raised a pledge move, Damp let Self-Destruct through, Spectral Thief
  left the target's boosts in place, Contrary did not turn Electro Shot's boost, and Quark Drive and Protosynthesis
  were not charged by the field. All only in strikes.

The same sweep over Champions and past data, with `FOCUS`, found more. Shared with turns: Mega Sol left the defensive
boosts of snow and sand standing, Weather Ball and Solar Beam ignored it, Wonder Guard stopped Struggle, and Trump
Card started at 8 PP where the sim keeps it at 5. In strikes only: Spicy Spray's burn and Mummy's ability change did not
reach the later hits of the same move, and Knock Off left Leftovers in place between uses.

Two disagreements are left alone. The sim faints an Explosion user before its damage is worked out, so Defeatist, the
Ruin abilities and Fairy Aura read a fainted holder. And it changes Zen Mode, Schooling and Shields Down formes at the
end of a turn, where a strike takes the forme the stated HP calls for.

### The other side kept moving after the battle had ended

Found 2026-09-27, while comparing Justified against the sim. If a mover's own backlash (Life Orb, Rough Skin,
a Rocky Helmet) knocked out the last Pokemon on its side, the sim ended the battle on the spot and the other
side never acted. The projector skipped only a *fainted* mover, so the survivor still used its move: its PP
fell, and a boosting or damaging move would have changed more. The residual step already stopped for a
wiped-out side, and the action loop did not. Found because a scenario compared the whole turn rather than
hp alone; the existing Rocky Helmet knockout case compares hp, which the extra move never touched. Closed in
`following`: once a side is wiped out, the remaining actions are skipped.

### `DamagingHit` ran ahead of the move's own effects

Found 2026-09-27, while widening `damagingHit` to raise stats and inflict statuses. The sim's per-hit order
is damage and drain, then self-drops, then secondaries, then `DamagingHit`. The projector ran `DamagingHit`
right after drain. While every answer only damaged the attacker, the two orders reached the same states.
Once an answer can move the holder's stats they diverge: a Stamina holder at −6 Defense hit by Crunch ends at
−5 in the sim (the drop fails first, then Stamina raises it), and at −6 in 20% of branches in the old order.
That case is in `punish.test.ts`, and it fails if the order is reverted. It needed a level 20 attacker: at −6
Defense, a full-strength Crunch knocks Blissey out and neither order can show.

### The census had no signature for `onUpdate`

Found 2026-09-27, while opening the status-immunity abilities. Every one of them pairs its block with an
`onUpdate` that cures the status if the holder already has it, and no census signature named `onUpdate`, so
nothing that reacts at that step was ever flagged. The oracle confirmed two silent wrong answers in entries
marked inert. **A Sitrus Berry holder at or below half health eats the berry before anyone moves**, and it
would eat one between any two actions after falling there, while the projector kept the berry. **A Mental
Herb holder under Taunt uses the herb and drops the Taunt**, and the projector kept both. Limber, Insomnia,
Immunity, Water Bubble and Own Tempo accepted a spec holding the very status they cure, and played the turn
out with it. The oracle cannot even build that state; its setup has the status stripped straight away.

Closed with an `update` hook, consulted from each active Pokemon at the start of the turn and after every
action, with the census signature `onUpdate`. The signature flagged exactly those eight entries. `cures`
declares what an entry clears, and a Pokemon holding something its own entries cure is refused, since there
is no oracle for the cure itself. Sitrus Berry is held `unreviewed: ['update']` until berries are modelled.
The check at the start of the turn is not redundant with the ones after each action: a holder knocked out
before it acts is skipped afterwards, but the sim had already cured it.

*Same lesson as `onTryAddVolatile`, one step further.* A signature list is only as complete as the events
it names. Before trusting a green census, list which of the sim's events *no* signature covers. `onUpdate`
was the one that had turned live answers wrong.

### `TryHit` sat behind the checks it runs ahead of

Found 2026-09-27, while opening the absorbing abilities. `blocksMove` had been put at the top of `lands`, but
the status path checks the type chart and powder *before* it calls `lands`, and Prankster's Dark check sat
beside it in the same step. The sim's order is `TryHit`, then type immunity, then the move-specific
immunities (powder, Prankster), then accuracy. While the only `TryHit` handler was Psychic Terrain, the
wrong order could not show: whichever check stopped the move first, nothing changed. An absorber changes state
at that step, so Thunder Wave into a Ground-type Volt Absorb would have failed without healing.

It is closed by making `TryHit` a step of its own, `tryHit`, called first on every path aimed at another
Pokemon, with the absorbers' state change applied there. Moving the absorb call back behind the type check
fails the Ground-foe comparison in `tryhit.test.ts`. *A step that only ever says no can sit anywhere among
other steps that only say no. Once one of them can say yes-and-change-something, its position is load-bearing
and needs a scenario that pins it.*

### The census had no signature for blocking a volatile

Found 2026-09-27, before flinch secondaries opened. `onTryAddVolatile` appeared in no census signature, so an
entry that stops a volatile was invisible to the inert check. Inner Focus was supported and would have let
every flinch through, silently, the moment volatile secondaries answered. Adding the signature flagged
exactly Inner Focus and Own Tempo; both now declare `blocksVolatile`. *Before opening a path, check that the
census can see every handler the path's mechanic runs through* — the reachability assertion only proves a
declared hook is consulted, never that a handler was declared at all.

### The sim asks Unaware about the wrong target behind a Substitute

Found 2026-12-29 by the doubles sweep. Unaware compares its holder with `battle.activeTarget`, which `getSpreadDamage` sets
for each target. A Substitute's damage is worked out earlier, in `onTryPrimaryHit`, when `activeTarget` is still the last
target the accuracy step looked at. So a spread move into a Substitute can keep boosts Unaware should ignore. The
projector ignores them, and the sweep skips Unaware with a Substitute in doubles.

### The sim counts a dart a Substitute took as damage

Found 2026-12-29 by the doubles sweep. When Dragon Darts splits between two foes, `hitStepMoveHitLoop` restores
`targetsCopy` from `targets` before it calls `gotAttacked`. That brings back a target `spreadMoveHit` had dropped because
its Substitute took the hit, so it is recorded as struck for 0. Metal Burst and Comeuppance from behind that Substitute
then return 1 instead of failing. Every other move, and Dragon Darts at one target, fails. The projector returns nothing,
and the sweep skips the pairing.

### A knockout is not a faint until the hits end

Found 2026-10-08, while building the ability-ignored rule. The projector treated 0 HP as fainted the moment
it was dealt. The sim does not: a Pokemon knocked out by a hit stays in `getAllActive()` until
`faintMessages`, which `hitStepMoveHitLoop` runs once the hit loop finishes. That is after drain, self-drops,
secondaries, `DamagingHit` and the per-hit `Update`, and before recoil, `selfBoost` and
`AfterMoveSecondarySelf`. No earlier rule could show the gap, because none read whether *another* Pokemon was
still standing. Neutralizing Gas does. A holder knocked out by Close Combat still gasses while the
attacker's self-drops land, so Contrary does not reverse them. By the time the recoil of the same Double-Edge
lands, the gas has ended, and Rock Head spares it. Magic Guard spares Life Orb on the knockout the same way.

`ActiveMove.standing` records who was up when the hits began, and a gas holder in it still counts at 0 HP
until the hits end. It is a list rather than a flag because a Pokemon that fainted *before* the move began is
already processed. In singles that cannot reach a hit loop, since `deliver` needs both sides standing, but in
doubles it would.

**Sheer Force is settled before the gas ends.** The sim skips Life Orb for `move.hasSheerForce`, which
`onModifyMove` writes as the move begins, while the gas is still out. A Sheer Force holder woken partway
through the move therefore still takes Life Orb recoil. The projector asks Sheer Force at backlash time, so
that case refuses rather than spare the recoil. *A decision the sim makes in `onModifyMove` and reads later is
frozen at move start. A hook that re-asks it later is right only while nothing in between can change the
answer.*

## The bug class that dominates: handlers that never fire

A handler that is written, registered, and never invoked returns a plausible number. No test can tell
"this ability does nothing here" from "this ability was never asked". Seven instances were found in a
single day:

| | |
| --- | --- |
| `heatproof` | fully implemented, never invoked — the base-power chain consulted the *attacker's* ability and item only |
| ability stat modifiers | no stage existed at all; damage read `attacker.stats[stat]` raw, so Dragon's Maw, Transistor, Fur Coat and the Ruin quartet were silent |
| target immunity | the immunity hook was consulted on the move and the weather, never the target |
| `onEat` | implemented for two berries, reachable only from a hook the live path never calls |
| four declared hooks | `onAnyBasePower`, `onModifyWeight`, `onResidual`, `onModifyMoveStat` — declared, never called |
| burn | applied as a blanket damage modifier with no category check, **halving special damage too** |
| the oracle itself | `setStatus(pokemon.status)` instead of `setStatus(p.status)`, so every status-dependent differential test ran against a healthy Pokémon |

Two defences, and they catch different things:

- **Reachability assertion** — declare which participants are consulted for each hook, then assert no
  handler is defined for a hook nothing consults. Catches the orphans. **It does not catch
  `heatproof`**: that declared a hook which *is* consulted, just from the wrong side, and nothing in
  the tables says an ability is defender-side. Polarity is not checkable from data.
- **Differential sweep against the sim** — catches everything else, including polarity and wrong
  constants. This is the load-bearing one.

**Built 2026-09-14, and the declaration is the work.** The assertion is four lines; what it needed was
`CONSULTED` — every hook's consult sites written down once, with every step walking it instead of
composing its own chain. A declaration the steps merely *agree with* would have rotted in a week; one
they are driven by cannot. Doing it the other way round — scanning the steps for what they consult —
would have proved nothing the census does not already prove.

Nothing is stranded today, which is worth reporting only because the same sweep against a `residual`
declaration narrowed to borne sites names six weather and terrain conditions the tables already hold.
A sweep that finds nothing and a sweep that looks at nothing read identically in a passing run.

Writing the declaration turned up its own small finding: three reads — `ignoresBoosts`, `neverMisses`,
`suppressesSecondary` — had hand-restricted themselves to *borne* sites, so a side condition or a
weather that answered them would have been ignored. No condition defines any of the three, so the
restriction had never cost anything; it was a silent bet that no condition ever would. They derive
from the declaration now, and the bet is off the table.

## Silently wrong, and still unfixed in `dmg`

Damage-relevant and returning plausible numbers with no complaint:

| | reported | actual |
| --- | --- | --- |
| Electro Ball | 8 | 494 |
| Revelation Dance | 184 | 504 |
| Freeze-Dry | 72 | 288 |
| Ruination | 100 | 252 |
| Endeavor | 3 | 163 |
| Hard Press | 1 | 52 |
| Psywave | 1–4 | 50–150 |
| Tri Attack, Dire Claw | damage right, **status silently dropped** | |
| Sharpness, Dragon's Maw, Rocky Payload, Transistor, Sword of Ruin | 1.3–1.5× low | |
| Purifying Salt | ~2× high | |
| Well-Baked Body, Earth Eater, Wind Rider | full damage | **zero** |

The last group is the worst class: substantial damage reported against a hard immunity.

## Random branches: the full gen 9 census

Every move whose handler code calls `randomChance` / `random` / `sample` — 28 moves, of which four
matter:

| move | shape |
| --- | --- |
| Fickle Beam | 30% double base power |
| Present | 20% heal / 40% 40 BP / 30% 80 BP / 10% 120 BP |
| Magnitude | `random(100)` → 7 base powers, weights 5/10/20/30/20/10/5 |
| Shell Side Arm | 50/50 category, **only on an exact damage tie** |

Magnitude and Shell Side Arm need *conditional* branch lists — Magnitude branches only if the caller
did not pin it, Shell Side Arm only on a tie — so branch declarations must be a function of the
participants, not a static array.

The rest are status moves, random durations, or **move-calling moves — Metronome, Sleep Talk, Assist,
Copycat, Mirror Move, Me First, Nature Power — which are an explicit non-goal.** The move that
resolves is drawn from a pool at runtime, so the input model stops applying and a faithful answer is
a mixture over ~900 sub-distributions that answers nobody's question. Refuse them by name.

## Mechanics facts worth not re-deriving

- **Berries fire between hits, not after the move.** Measured decisively: a ten-hit move that KOs a
  499/714 target without a berry leaves it at **127 HP with Sitrus**. End-of-move healing cannot
  resurrect a fainted Pokémon. Note that the obvious experiments *cannot* distinguish the two models
  — with no faint and no HP cap, `start − damage + heal` is identical either way. Only a case where
  the berry prevents a faint separates them.
- **Ordering within a multi-hit move is not exchangeable.** Stamina raises Def per hit, Focus Sash
  and Sturdy only trigger at full HP, and a Sitrus threshold crossed in a different order gives a
  different result. `(hits, crits)` is a sound output *label*, but never a licence to enumerate
  combinations instead of permutations. Iterate hit by hit.
- **Paralysis is not a link in the Speed modifier chain.** It carries
  `onModifySpePriority: -101`, calls `finalModify` to collapse everything before it, and then applies
  a plain `Math.floor(spe * 50 / 100)`. Chaining it as a 0.5 modifier instead agrees for most values
  — 39,000 of 42,000 combinations of the supported Speed modifiers — and differs only where the
  intermediate is odd in the right way. Blissey at −1 Speed under a Choice Scarf is one: 72 the real
  way, 73 chained.
- **The 16 damage rolls are not always 16.** Psywave's damage callback returns 101 equally likely
  values. Do not bake the roll count into a kernel, a memo key, or any packed representation.

## Structural facts measured in `dmg`

Observations about the old codebase, recorded without any claim about what should replace them.

**Two types were doing four jobs.** The partial spec a caller writes, the complete battle, the
invariants that hold across one advance, and the thing that actually varies between branches were all
served by two overlapping types, and most of the trouble traced back to that overlap.

**Copying dominated.** Advancing one branch ran `{...defender, hp, boosts, item, hurtThisTurn}` —
25 fields copied to change 4 — plus a fresh state and sides array, about 430,000 times in a single
ten-hit resolve.

**Categorical vitals are low-cardinality.** Everything a move can change except `hp` — boosts, item,
status, volatiles, pp — takes very few distinct values within one advance: usually one, up to about
eight against Stamina or a consumable item. `hp` is the only dense axis.

**The move was part of the merge key.** The pending action sat inside the state that outcomes were
keyed by. Two consequences, both real bugs: a move-data branch flag leaked into resulting states and
had to be scrubbed before accumulating, and outcomes that differed only by the move used failed to
merge. What a state *carries* and what an outcome is *keyed by* are separate questions; `dmg`
answered them with one object.

**Five hand-rolled branch shapes.** The stochastic axes — move data, accuracy, hit count, damage roll
and crit, secondaries, speed order — were expressed as five separate interfaces plus a bare
`number[]`, each with its own denominator arithmetic, while a correct monadic `flatMap` sat unused
forty lines away.

**Crit and the damage rolls are one transition, not two.** Crit is an input to damage, not a property
of the resulting state.

**Termination is not derivable from the state.** A line of play can end mid-move, and a missed move
leaves the state untouched, so nothing in the resulting state records that it ended. Whether a move
is *done* and whether it *landed* are separately necessary: a move that connected and fainted the
target still applies its secondaries, while a move that missed applies none.

**Handler scope was a ceiling.** Four tables with three different scope shapes, one of them already a
union. The narrowest scope was an arbitrary participant-shaped subset that excluded the field and the
opposing Pokémon — at least 15 of 62 unimplemented abilities needed something it did not carry. The
berry handlers mutated a throwaway context object, so they were wrong even when reached.

**What one-sidedness baked in.** The action was singular and part of the state; the move resolver
read attacker and target from it, fixing direction everywhere; speed was computed but never used to
order anything, and ties were a branch nobody enumerated; residuals were not modelled at all and
`onResidual` was declared but never called. The entire "unsupported" list was attacker-affecting —
self effect, recoil, drain, crash damage, contact punishment — refused because a one-sided
calculator had nowhere to put damage reflected back onto the attacker.

**The exactness horizon sits around six hits.** Past that the integer counts leave the
exactly-representable range. The arithmetic itself is fine — JS numbers are float64 already and
summing positive counts has no cancellation, so sums past 2^53 stay correct to ~1e-16 relative — but
an assertion of exact equality stops holding there. `dmg` spent real time chasing a phantom "merge
bug" that was this horizon wearing the wrong error message.

**Nothing underflows.** The smallest probability in a ten-hit enumeration is ~1e-36 against float64's
~1e-308 floor. No branch needs discarding for representability, so pruning is always a deliberate
choice rather than a necessity.

## Performance: measured in this repo

Measured 2026-09-11. Three changes, landed together, every outcome count identical and all 259 tests
green throughout.

**Measure outside jest.** The first pass of these numbers was taken through a jest-hosted bench and
was not reproducible — the same build varied 300 ms to 700 ms run to run, which is larger than two of
the three changes being measured. The table below is best-of-15 from a standalone script over the
CJS build, before and after taken back to back on an idle machine, and it does reproduce. The
intermediate per-step figures from the jest harness are discarded rather than recorded.

| scenario | before | after | |
| --- | --- | --- | --- |
| Icicle Spear 1v1 | 376 ms | 180 ms | 2.1x |
| Icicle Spear 6v6 | 1089 ms | 493 ms | 2.2x |
| Scale Shot 1v1 | 518 ms | 217 ms | 2.4x |
| Scale Shot 6v6 | 1401 ms | 346 ms | 4.0x |

### Inert bench-mates cost about 2.9x runtime

The cleanest measurement in the set. A 6v6 and a 1v1 of the same scenario reach the **same 414
outcomes** — the five bench Pokémon a side cannot change during the turn — yet 6v6 ran 2.9x slower
(1089 ms against 376 ms). The whole difference is key size: `vitalsKey` serialises every team member,
so one battle key is 1596 chars against 360, and building one cost 12.9 µs against 3.1 µs. Roughly
119,000 key builds happen in one multi-hit resolve.

Memoising the key per object at each level — `WeakMap` on `PokemonVitals`, `SideVitals`,
`FieldVitals`, `BattleVitals` — is what the `build`/`vitals` split makes possible:
`withHp`/`withBoosts`/`withPp` preserve object identity for untouched vitals and `withVitalsOf`
rebuilds only the touched side, so about 11 of 12 Pokémon and one of two sides hit the memo every
branch. The jest suite went from 18.5 s to 10.7 s.

**It does not remove the team-size penalty, and that is the instructive part.** After memoisation
6v6 is still 2.74x the 1v1 cost. Each new battle produces a new `BattleVitals` and a new `SideVitals`
for the struck side, so per branch the leaves are free but a ~750-char side string and a ~1600-char
battle string are still *concatenated*, and `accumulate` still hashes the full 1600 chars on the
`Map` get and again on the set. Memoisation removed the encoding, not the concatenation or the
hashing. Only interning shortens the key itself.

**This is not the rejected "intern by object identity" design.** That one failed because identity was
used *as the merge key*, so a fresh boosts object from Stamina stopped everything merging. Memoising
a value-derived string keyed by object identity is the thing this document already recommends
("intern by value, memoised per object"): a miss simply recomputes the correct string.

### `damageAt` recomputed the whole formula 16 times per crit branch

`hit.roll` is read at exactly one line. Everything above it — base power, both stat lookups, both
stage lookups, `borneByBoth`, the weather pass, the crit multiplier — is roll-independent, and
`stabFor` ran a *second* `borneByBoth` per roll. Splitting the roll-invariant prefix into a `Charge`
computed once per crit branch, with only the roll tail per roll, took the entire damage path out of
the profile: `borneByBoth` 5.5% → below 0.3%, `damageAt` 3.2% → gone, `statOf` 1.0% → gone.

This is the same shape as `dmg`'s finding #2, and it was worth the same order of magnitude.

### Where the cost sits now

After all three changes, ~65% of runtime is the key-and-merge machinery:

| | |
| --- | --- |
| `accumulate` | 45.8% |
| the key memo lookup | 15.4% |
| garbage collector | 12.8% |
| `keyEncoder` | 4.0% |
| `finish` | 3.0% |

**The predicted `finish()` optimisation was not justified.** Unconditional GCD normalisation on every
`flatMap` looked like an obvious cost and measured 3.0%. Do not spend the threshold-tuning work on it.

The one real lever left is that `accumulate` hashes a ~1600-char string on every `Map` get and set,
and `executionKey` builds a fresh concatenation per call, so the hash is never cached. Interning each
distinct vitals key to an integer would shorten it to ~10 chars. It is deliberately **not** done here:
interning must be *by value* to stay correct, which needs a strong `string → number` table, and a
module-level one is an unbounded cache that never frees — a genuine leak for the long-running server
case. The table has to be scoped to a projection before this is safe.

## Performance in `dmg`: what actually cost, in order

Measured across eight optimisation steps on `dmg`, which took a five-hit move from 129 ms to 14 ms
and a ten-hit move from 127 ms to 55 ms.

1. **Allocation, by a mile.** Copying 25-field participant objects per branch; ~430,000 per ten-hit
   resolve.
2. **Redundant work hoisted out of loops.** Rebuilding the per-hit move object once per *bucket*
   rather than once per *hit* was 16.6% of runtime on its own.
3. **Keys, but only when long.** Full state keys were 40% of runtime at their worst and 5% after
   narrowing them to the fields that actually vary.

Two measurement traps:

- **Micro-benchmarks with short keys lie.** 1–3 character keys are cached by V8, making strings look
  faster than numbers. With realistic ~35-character keys over 5,000 distinct values: strings 14.5 ms,
  **numbers 4.7 ms**, and building the string was 10.2 ms of the 14.5.
- **Profile after every change.** The dominant entry moved four times across eight steps —
  `flatMap`, then `forHit`, then the merge, then allocation. Optimising the previous profile's
  hotspot wastes the work.

**And the rule that governs all of it: do not relocate the cost.** Judge a change by total work
removed, not by the line it improves. Packed keys move cost from string building into hashing.
Hash-consing moves hashing to construction. Returning branches unmerged halves keying and doubles
allocation. The only structural win is not creating the object at all.

## Rejected designs, and what killed each

- **Branch logic keyed on a label string** (`move.branch === 'allOut'`) — makes a *reporting name*
  load-bearing; rename the label and a damage calculation changes. The branch must set real data;
  the label is telemetry only.
- **A declared stage table** replacing the hook vocabulary — restructured the half that worked. Of 24
  hooks, 20 return `number | undefined`; that layer was already a uniform functional
  `(scope) => modifier`. Every defect was a *call-site* problem, not a naming one.
- **Stages plus an explicit role sub-key** — Water Bubble boosts its holder's Water moves *and*
  weakens incoming Fire, so the same entry is walked in both roles. The design reduced to reinventing
  the `onSource` prefix one level down.
- **An `onAbsorb` hook** — it had no trigger of its own, which is the same implicit coupling that
  killed `heatproof`. The immunity decision *is* the trigger, so the consequence belongs in its
  return value.
- **Splitting handler scope by kind** (state-triggers take a plain participant, modifiers take the
  full context) — the resist berries need context data *and* consume the item, so one handler is both
  kinds. The effect channel is orthogonal to scope.
- **Interning a variant by object identity** — correct but catastrophic: the boosts object identity
  is preserved *unless* Stamina fires, and when it does every branch gets a fresh id, nothing merges,
  and the process runs out of heap. "The failure mode is slowness, not a wrong answer" was too
  generous. Intern by value, memoised per object.

## The characterization harness needs two properties

Or it silently passes while answers change:

- **Compare probabilities, not counts.** GCD normalisation legitimately moves a denominator — one
  refactor took a total from 6.97e35 to 8.6e33 while changing no answer.
- **Sort keys, and round.** Label insertion order produced three phantom failures on the first run;
  past the exactness horizon the last ulp moves with accumulation order. Rounding to 12 significant
  figures is far tighter than any mechanic-level change and far looser than float noise.

And **prove the harness bites** before trusting it: perturb a constant, confirm it fails, revert. A
baseline nobody has shown can detect a change is worth nothing.
