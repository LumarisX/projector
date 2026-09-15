# Milestone 1 — one two-sided turn, oracle-exact

**Complete 2026-09-14.** Every phase below is done; the scenario `SCOPE.md` asks for lives in
`src/test/golden.test.ts`.

The work sequence to reach what `SCOPE.md` defines as done: a named scenario where every branch's
probability matches a forced-branch `@pkmn/sim` run exactly.

This sequences work and states what each step must prove. It does not prescribe an internal design —
that is still deliberately unwritten, and nothing here should become an architecture doc.

## Decisions closed 2026-09-09

These were the open questions blocking the first steps. They are now settled; `SCOPE.md`'s open list
shrinks to nothing for milestone 1.

| | |
| --- | --- |
| what a battle in a projection carries | **the action that produced it, as telemetry** |
| EV default | **0** — the only fully-specified option; "competitive" needs a per-species spread rule no data source supplies |
| analysis layer in M1 | **raw distribution plus a debug renderer**, no product queries |
| nature | **Serious** |
| gender | the species' fixed gender, else **male** |
| happiness | **255** |

The first one carries a cost that must be paid structurally, not by discipline: `dmg`'s worst merge
bug was the action sitting inside the keyed state. Carrying it as telemetry is fine, but the merge
key must be **derived from a mapped type over the keyed fields** so that adding a field to a battle
is a compile error until it is classified as keyed or telemetry. That is step B2 and it is not
optional.

## Phase A — the oracle

`SCOPE.md` calls this the critical path, and it comes first because it defines what a resulting state
even is. Nothing in phases B–D computes anything until A is done and shown to bite.

**Done 2026-09-09.** It lives in `src/test/oracle/` — `rng.ts` (the seam and the decision vocabulary),
`snapshot.ts` (the resulting-state extractor), `scenario.ts` (setup with read-back checks) and
`run.ts` (one scripted turn, and the exhaustive walk). It sits under `src/test/` on purpose:
`tsconfig.build.json` excludes that directory, so the sim cannot reach the published build, and
`src/test/dependency.test.ts` fails if any shipped file imports it.

### A1 — the resulting-state vocabulary and extractor

Read a finished `@pkmn/sim` turn back out into a plain, comparable snapshot: per Pokémon, hp, status
and its counter, boosts, item, ability, volatiles and their counters, pp, tera state, fainted; per
side and field, weather and terrain and their remaining turns, screens, room, turn number.

This extractor **defines the projector's battle vocabulary**. The projector's own state type is this
snapshot plus the teams behind the actives. Writing it first means the state model is defined as
"what the sim ends a turn with", which is exactly the bar.

*Done means:* a battle set up, one turn run, snapshot taken, and a hand-written expectation matches.

*Trap:* `dmg`'s oracle wrote `setStatus(pokemon.status)` where it meant `setStatus(p.status)`, so
every status-dependent comparison silently ran against a healthy Pokémon. The setup must **read the
applied state back and assert it**, not assume the write landed.

### A2 — the forced-branch driver

Replace `battle.prng` with a scripted object implementing `random(from, to)`, `randomChance(n, d)`,
`sample(items)` and `shuffle(items, start, end)`. Verified against `@pkmn/sim` 0.10.11: this is the
**only** seam needed. `battle.random`, `battle.randomChance` and `battle.sample` all delegate
straight to it; `battle.randomizer` — the damage roll — is `this.random(16)` underneath; speed ties
go through `prng.shuffle` over the tied sub-range. Implement `shuffle` as an explicit permutation
choice rather than delegating, or the tie axis leaks back into real randomness.

Every call is logged with its arguments and answered from a scripted path. The arguments give the
**exact branch weight for free** — `randomChance(n, d)` is n/d against (d−n)/d, `random(n)` is 1/n
each — so no branch weight in the harness is hand-written.

*Done means:* the same script produces the same snapshot byte for byte, and a script naming decisions
the turn never reached, or an option a decision does not have, is an error rather than a silent
fallback. A script that runs *short* is not an error — padding it with the first option is how the
next frontier is discovered.

Speed ties need an explicit policy here, not a default nobody chose: the sim re-breaks a tie at every
sort it runs, eleven times in one mirror turn (`FINDINGS.md`). `branch` is exact and the default;
`pin` fixes one tie ordering and is recorded on the result so a conditional answer cannot be mistaken
for an exact one.

*Why the strictness matters:* the consumed-decision log **is** the branch census. If the projector
enumerates a different set of axes than the sim asked for, the harness names the discrepancy. This
catches the "handler that never fires" class from the opposite direction to a reachability
assertion — including axes nobody thought to model, such as sleep and confusion durations.

### A3 — the exhaustive reference distribution

Depth-first over the decision log: replay a prefix, take the next unexplored value at the frontier,
recurse until every path is walked. Multiply the intercepted weights along each path, group by
resulting snapshot, and add. That is a complete exact distribution produced by the oracle alone,
before the projector exists.

*Done means:* the weights sum to exactly 1 over a scenario with a known answer, and two paths reaching
the same snapshot appear as one entry.

*Budget, measured 2026-09-09:* a full battle construction plus one turn costs **0.41 ms**, and the
depth-first walk runs roughly two sims per leaf. That puts 32 leaves at nothing, 2,000 at 1.7 s and
16,000 — the size of a turn where both sides use a damaging move with a secondary — at 13 s. A
speed-tied mirror under the `branch` tie policy is 2M leaves, about 29 minutes, which is what makes
the tie policy a real decision rather than a knob.

If a scenario outgrows that, `Battle.toJSON` / `Battle.fromJSON` allow prefix caching — but
`fromJSON` reconstructs `battle.prng` from a seed, so the scripted object has to be reinstalled after
every restore. Cheaper first moves: keep exhaustive scenarios to moves without secondaries and
distinct speeds, and use single-path comparisons for everything else.

## Phase B — the substrate

### B1 — the distribution primitive

**Done 2026-09-09.** It lives in `src/probability/` — `rational.ts` (exact bigint rationals, now the
one implementation: `src/test/oracle/run.ts` imports it rather than carrying its own) and
`distribution.ts`. Labels convolve along an axis two steps both set, so crit counts add without a
counter primitive; a non-numeric axis set twice is refused.

Exact integer-weighted distribution with a monadic `flatMap` over LCM common denominators, and a
merge that adds weights for equal keys. Pure, no domain knowledge. Rebuild from the idea; `dmg`'s
420 lines are not a starting point.

Labels ride inside a merged outcome as a marginal and **never** key it — two paths differing only in
crit count still merge, and the counts add. Get that backwards and merging stops working.

*Done means:* weights sum to the denominator after any composition; a property test that flatMap
composes associatively; a test asserting that outcomes differing only by label merge.

*Trap:* compare probabilities, never counts. GCD normalisation legitimately moves a denominator — one
`dmg` refactor took a total from 6.97e35 to 8.6e33 without changing an answer.

### B2 — battle types and the merge key

**Done 2026-09-09.** It lives in `src/state/` — `build.ts` and `vitals.ts` (what a turn cannot and can
change), `battle.ts`, `role.ts` (the classification primitive) and `identity.ts` (the tables and the
key functions derived from them). `producedBy` never reaches a key, and neither does the build.

The types the API boundary needs: `spec`, `battle`, `projection`. Split what a battle **carries** from
what an outcome is **keyed by** — `dmg` answered both with one object and it cost two real bugs.

The keyed projection is a mapped type over the battle's fields, each classified keyed or telemetry, so
a new field fails to compile until classified. `producedBy` is telemetry.

*Done means:* deleting a classification entry produces a `TS2741` naming the missing property. Prove
it by doing exactly that once.

*Also decide here, guided by `FINDINGS.md`:* termination is not derivable from a resulting state — a
missed move leaves the state untouched. Whether a move is *done* and whether it *landed* are
separately necessary, and both belong in the resolution, not the state.

### B3 — `spec → battle`

**Done 2026-09-09.** It lives in `src/spec/`, refuses through `src/refuse.ts`, and `src/test/fixtures.ts`
is gone — the oracle now builds its sets from a resolved battle through `src/test/oracle/adapt.ts`,
which refuses any state the oracle's own setup cannot apply.

The single defaulting site, per the table in `SCOPE.md` with the † entries now settled. No parser or
convenience layer re-derives what a missing field means.

*Done means:* a spec naming two species and a move, and a spec writing every field to those same
values, resolve to equal battles. A sparse spec resolves to exactly one battle, never a distribution.

*Also delete `src/test/fixtures.ts` here.* It fills in level, nature, gender, happiness, EVs and IVs
so phase-A scenarios stay readable, which is a second implementation of defaulting living on
borrowed time. Once a battle resolves, oracle sets are built from the resolved battle and nothing is
left for a fixture to fill.

## Phase C — the turn

### C1 — action order

**Done 2026-09-09.** It lives in `src/turn/` — `speed.ts` (a port of `Pokemon.getActionSpeed`, with the
sim's `modify`/`trunc` arithmetic) and `order.ts` (priority, then speed, then a uniform branch over
each tied group). Speed and priority modifiers come from `src/mechanics/`, whose tables refuse
anything they have not been shown: the data layer exposes no hooks, only prose, so a declared support
list is the only honest default.

Priority, then speed, then ties as a branch axis. This is the thing `dmg` structurally could not do:
it computed speed and ordered nothing, and never enumerated the tie.

*Done means:* a scenario with a genuine speed tie projects both orders at 1/2 each, and the harness
confirms the sim consumed a `shuffle` at the same point.

### C2 — move resolution

Accuracy, hit count, then per hit crit and damage roll as **one** transition (crit is an input to
damage, not a property of the resulting state), damage application, effects pointing back at the
attacker — recoil, drain, crash, contact punishment — then secondaries.

**Accuracy done 2026-09-09.** It lives in `src/turn/accuracy.ts` — a port of `hitStepAccuracy` with
the sim's `runEvent` chain semantics, and the branch it implies. `src/mechanics/scope.ts` grew a
two-participant `Engagement` view, since accuracy is the first thing here that reads both sides at
once. The tables gained an `accuracy` hook against the census in `FINDINGS.md`; Sand Veil, Unaware and
Gravity moved out of the inert lists, and Zoom Lens is refused until the turn loop can say whether the
target has already moved. Verified by comparing the computed accuracy against the numerator the sim
handed its own `randomChance` across sixteen scenarios, then perturbing four constants and confirming
each one fails.

**Hit count done 2026-09-09.** It lives in `src/turn/hits.ts`. The declaration a move makes about its
hits is a value participants can rewrite — Skill Link pins a range to its top, Loaded Dice rerolls a
low roll — and both of them delete `multiaccuracy`, which is what lets the step refuse per-hit accuracy
checks and still answer for real teams. Beat Up is refused by name; its count comes from the party.
Verified against a depth-first walk of the sim's own multihit decisions in six scenarios, then six
perturbations, each confirmed to fail. The pre-gen-5 spread is transcribed from the sim rather than run
against it — the oracle's format is gen 9 — and its test says so.

**Crit chance done 2026-09-09.** It lives in `src/turn/crit.ts`. The ratio is raised by participants on
the attacker and the `CriticalHit` event is answered by participants on the target, which is the split
the sim's own two events have; a block beats a guaranteed ratio and a move that always crits. Battle
Armor and Shell Armor moved out of the inert list. Verified against the sim's own crit decision in
twelve scenarios, then six perturbations, each confirmed to fail.

**The oracle now sets up volatiles, 2026-09-09.** `scenario.ts` applies them with the same read-back
discipline as status and boosts, and `adapt.ts` maps them off a resolved battle, so Focus Energy and
Laser Focus moved from projector-side assertions to full oracle comparisons. Two guards make it honest
rather than merely working: a volatile whose handlers read a stored source or target is refused
outright, and so is one whose applied state carries a key the spec did not set. The refusal list is
re-derived from the dex by a test rather than remembered, and `src/test/oracle/volatiles.test.ts` proves
both guards bite.

This unblocks the rest of C2 and C3 — confusion, substitute, taunt, flinch and the residual timers all
need a volatile the oracle can apply.

**Damage done 2026-09-10.** It lives in `src/turn/damage.ts` — base power, the stat pair with the
crit's boost-ignoring, the base formula, weather, crit, the roll, STAB, type effectiveness, burn and the
final modifiers, in the sim's order. `damageRoll` composes it with the crit branch into one transition,
carrying the crit as a **label** rather than a key so two rolls that land on the same damage still merge.
Moves that work out their own base power are refused against a list derived from the dex by a test, not
remembered; so are fixed-damage moves, OHKO moves and status moves, and an immune matchup is left to the
hit steps rather than answered as zero.

Thirty-four participants came out of the inert lists to get there — Huge Power, Guts, Technician,
Adaptability, Thick Fat, Sheer Force, the pinch abilities, Multiscale, the screens, the terrains, the
weathers, Life Orb, Choice Band and Specs, Assault Vest, Eviolite and Expert Belt. Iron Ball is refused
instead: it participates only through `onEffectiveness`, which no other entry needs.

Verified by comparing every one of 16 damage rolls, with and without a crit, against the damage the sim
actually dealt across 39 scenarios, then six perturbations, each confirmed to fail.

**The hit loop done 2026-09-10.** It lives in `src/turn/execute.ts` and is the first step that changes
state. It iterates **hit by hit** — never over combinations — recomputing crit, damage and the
interception against the state each hit leaves behind, and stops the moment the target faints. `hits` and
`crits` ride as labels that convolve across hits, so two paths reaching the same state merge and their
counts add; the resulting state and whether the move landed are what key it. Sturdy, Focus Sash and Magic
Guard came out of the inert lists to answer the `Damage` event, and the Sash is spent as part of the
state it saves.

Verified against `enumerateTurn` over the whole move — every crit and roll of every hit — comparing hp,
item and last item, across nine scenarios including a target that faints partway and a Sash spent between
hits. Six perturbations, each confirmed to fail.

**What the move costs its user done 2026-09-11.** It lives in `src/turn/self.ts` behind a new `self`
hook. Drain heals per hit from inside the loop; recoil, the crash and the item toll come after it, in the
three separate places `FINDINGS.md` now records. All of them read the damage **dealt**, which is
recoverable from the target's HP delta — so nothing new is carried on an outcome, and the merge key is
untouched. Rock Head, Magic Guard and Life Orb came out of the inert lists, and Sheer Force gained the
suppression of the whole `AfterMoveSecondarySelf` step that its Life Orb interaction actually is.

Verified against `enumerateTurn` across nineteen scenarios, reading **both** actives' hp, item and last
item rather than the target's alone — the existing hit-loop comparison was widened the same way, since a
move can now touch its user. Twelve perturbations, each confirmed to fail: drain rounding, drain's cap at
full health, drain off the rolled damage rather than the dealt, recoil rounding, recoil's floor of one,
the crash fraction, the crash firing on the branch that hit, the item toll firing on a miss, Rock Head
blocking causes it should not, Sheer Force's suppression inverted, Magic Guard blocking nothing, and the
Life Orb taking an eighth.

What a move does to its user that this **refuses** rather than guesses: `selfdestruct`, `selfSwitch`, a
`self` hit effect (Close Combat's drop, Draco Meteor's), `selfBoost`, a `heal` share, `struggleRecoil`,
`mindBlownRecoil` and Chloroblast. Every one of them was silently doing nothing before this step.

**Contact punishment done 2026-09-11.** It lives in `src/turn/punish.ts` behind a new `damagingHit` hook,
consulted on the target and applied to the attacker through the same block the self-effects go through —
so Magic Guard declines it for free. Rough Skin, Iron Barbs, Rocky Helmet and Aftermath answer; each takes
its fraction of the **attacker's** maximum hp, and the event fires on the hit that fainted the target,
which is what Aftermath needs. The hit loop gained its second break condition: the attacker can now faint
in the middle of its own move.

Verified across ten more oracle comparisons, and nine perturbations, each confirmed to fail: Rough Skin's
fraction, Rocky Helmet's fraction, Aftermath firing on a surviving target, every move counting as contact,
no move counting as contact, the chain stopping at its first answer, the hit loop running on past the
attacker's faint, Magic Guard letting punishment through, and the `hits` marginal on a move cut short.
**The handler ordering is not among them** — `FINDINGS.md` records why nothing can currently distinguish
it.

Refused rather than answered: Static and Flame Body (a branch), a Weakness Policy (a boost), a frozen
target (it thaws to a Fire hit), and an Air Balloon — which turned out to be a silent wrong answer of the
kind the census structurally cannot see, since its Ground immunity comes from `isGrounded` and not from
any handler.

*Still unmodelled, and not silently:* `onTryHit` (the absorb abilities, Protect), and berries and
`onUpdate`. Secondaries are the next step. The census cannot flag what is left, because a handler with no
hook to be inert *for* is invisible to it. That is this technique's known limit, the same shape as the
reachability assertion's blindness to `heatproof`.

**The census is now a test, 2026-09-10.** `src/mechanics/census.test.ts` scans the gen 9 dex for the
handler names each hook corresponds to and fails if anything in the tables is marked inert while the dex
says it participates. The signature map is a mapped type over `Hook`, so **adding a hook is a compile
error until its handler names are written down**, and the census then names every entry that has to come
out of the inert lists. That is what replaces the manual discipline described below — it caught Hustle's
attack boost, which was missed by hand, and named all 34 damage participants at once.

*Note for whoever adds the next hook:* `reviewed: [...HOOKS]` and `INERT` both expand to whatever
`HOOKS` currently holds, so adding a hook silently marks every existing entry as reviewed for it. The
tables test that "reviews every entry for every hook" cannot fail as written. What has held the line so
far is running a dex-wide census for each new hook and pulling the affected ids out of the inert lists
before adding it — that is how Sand Veil, Unaware and Gravity were caught. If that discipline is ever
going to be trusted rather than remembered, `reviewed` needs to become a mapped type over `Hook` so a
new hook is a compile error on every entry.

*Traps, all measured:*

- **Iterate hit by hit, never over combinations.** Multi-hit ordering is not exchangeable: Stamina
  raises Def per hit, Focus Sash and Sturdy read full HP, and a Sitrus threshold crossed in a
  different order gives a different result. `(hits, crits)` is a sound output label, not a licence to
  enumerate combinations.
- **Berries fire between hits, not after the move.** Only a case where the berry prevents a faint
  distinguishes the two models — pick that as the test, because the obvious experiments cannot tell
  them apart.
- **The 16 rolls are not always 16.** Psywave returns 101 equally likely values. Nothing may bake the
  roll count into a kernel, a memo key or a packed representation.
- **Branch declarations are a function of the participants, not a static array.** Magnitude branches
  only if the caller did not pin it; Shell Side Arm's 50/50 fires only on an exact damage tie.

### C2.5 — the turn itself

**Done 2026-09-11**, and it was not in this plan: C1 ordered actions and C2 resolved one move, but
nothing composed them, so `actionOrder` had never run against the sim and the projector had never
resolved two sides. It lives in `src/turn/turn.ts` — `projectTurn(battle)` branches over the ordering,
then for each place in turn spends pp and resolves the move, skipping a side that has fainted, and
returns a `Distribution<ResolvedBattle>`.

Three things came with it. **PP** is spent per move, with a new `pp` hook that Pressure answers — it
had to, because the comparison reads pp. **Status moves** reach the engine now that both sides act, and
a move that declares no effect at all idles (`NO_EFFECT`, checked against the dex by a test) while every
other status move is refused. **A move whose target has already fainted** spends its pp and does nothing
— not even a crash, which the sim decides above `MoveFail`.

*The comparison changed shape here.* It reads the **whole** `BattleSnapshot` on both sides, holding out
only `turn`, `ended` and `winner`, and reports the flattened paths that differ rather than two enormous
strings. `FINDINGS.md` records the four wrong answers that found on the first run, including a PP-less
move quietly doing nothing where the sim Struggles. Ten scenarios, and nine perturbations, each confirmed
to fail: the ordering reversed, pp not spent, a pp-less move used anyway, a fainted side still acting,
Pressure costing nothing, a fainted target's move resolving anyway, and the three from the hit loop.

What is still held out of that comparison, and why: `turn` and the residual step land together in C3;
`ended` and `winner` are the battle ending, which is switching, and out of v1.

### C2.6 — what move is actually being used

**Done 2026-09-11**, ahead of the moves that need it. Every step re-derived the move from the
commitment, so there was nowhere for a move that resolves into something else to resolve, and the hit
loop assumed sixteen equally likely damages. Both are now gone.

It lives in `src/turn/variant.ts`. `resolvedMoves(battle, place)` returns a `Distribution<Move>` and is
branched **once per move**, above the hit loop, where the sim runs `onModifyMove`; the move it yields is
threaded through accuracy, hit count, crit, damage, the self effects and contact punishment, so the
*declared* move and the *resolved* move are now different things and only the pre-move steps — priority
and pp — read the declared one. Magnitude, Present, Fickle Beam and Shell Side Arm are all expressible
as weighted arms over a derived `Move`, which is what the sim does to an `ActiveMove`; adding them is a
branch in that one function.

`damagesAt` returns a weighted `Distribution<number>` instead of a sixteen-element array, and the hit
loop maps over it rather than counting each entry once. Psywave's 101 values and a stated damage's
single value now differ from an ordinary move only in what that distribution holds. `ROLLS` is local to
`damage.ts` and nothing downstream knows the number.

Two refusal lists came with it, both derived from the dex by a test rather than remembered:
`SELF_DAMAGING` (a `damageCallback` — Psywave, Super Fang, Counter, Final Gambit and seven more, which
were being caught only incidentally by the zero-base-power guard and told the wrong story about why) and
`RANDOM_RESOLUTION` (a damaging move with `this.random`/`randomChance` in a handler). The second list is
the one that mattered: **Fickle Beam and Shell Side Arm passed every existing gate** — neither declares
a `basePowerCallback`, so both were answered with a plausible, wrong number, Fickle Beam missing its 30%
double-power arm and Shell Side Arm always treated as Special. They are refused now.

### C2.7 — secondary effects

**Done 2026-09-11.** Until now a move's `secondaries` were dropped without a word, which put Tri Attack
and Dire Claw in the worst class the findings name: right damage, silently no status. Status secondaries
are modelled now and every other shape is refused.

It lives in `src/turn/secondary.ts`, applied per hit after the damage and the contact punishment, behind
a new `status` hook. Two things the dex does not tell the runtime had to become tables, because
`@pkmn/data` strips both: **which status a sampled secondary inflicts** — Tri Attack and Dire Claw carry
only `{chance}`, their `onHit` gone, so `SAMPLED_STATUS` names the three each can inflict — and **the
type immunities**, since `damageTaken` keeps `"brn": 3` on the sim side and drops it on the data side.
Both are derived from the dex by a test rather than remembered, the second against a generation cutoff
(Electric resists paralysis only from gen 6).

The chance splits over a common denominator of `100 × arms`, so an arm the target is immune to gives its
share back to *no status at all* rather than to its siblings — Tri Attack into a Fire type is 86.67%
nothing, 6.67% paralysis, 6.67% freeze, not 10% and 10%. **Sleep and toxic carry state**, and both are
exact: sleep branches over `this.random(2, 5)` into three durations carrying `time` and `startTime`,
toxic starts at `stage: 0`. Sheer Force is asked before the shape is read, so it suppresses a secondary
this would otherwise refuse.

The census pulled eight entries out of the inert lists — Immunity, Insomnia, Limber, Water Bubble,
Safeguard, Electric Terrain, Misty Terrain, and sun blocking freeze — and `SIGNATURES.status` reads the
handler source, because `onImmunity` answers for weather on Sand Veil and for status on Immunity and
nothing in the names distinguishes them.

Verified by comparing the **whole snapshot** against an exhaustive enumeration of the sim across six
scenarios, `statusState` included. Two limits on what that comparison can see, both C3's: a status with a
residual cannot be verified this way until the residual step lands, and neither can one applied to a
Pokémon that has still to act, because `onBeforeMove` — paralysis' 25%, freeze's 20% thaw, the sleep
counter — is not modelled. Every scenario is therefore built so the target has already moved, and the
splits themselves are asserted directly.

*Refused, not dropped:* a secondary that sets a volatile (Iron Head's flinch), one that changes stats
(Shadow Ball), one that works out its own effect (Throat Chop), and any move carrying more than one.
`turn.test.ts` lost Iron Head to this and uses Earthquake for that scenario now; it had only been
passing because the flincher moved second, so the volatile was gone by the snapshot.

### C3 — residuals

**Done 2026-09-13.** Net-new work, not a port — `dmg` declared `onResidual` and never called it. It
lives in `src/turn/residual.ts` behind a new `residual` hook, and the comparison now holds out only
`ended` and `winner`: `turn` moves with it.

The step gathers every effect on the field the way `fieldEvent('Residual')` does — the field and side
conditions once as their own handler, then again per active, then each active's status, volatiles,
ability and item — sorts them by order, speed descending and sub-order ascending, branches over
whatever ties, and folds. **The ordering is read from the generation**, not written down: `@pkmn/data`
keeps every `onResidualOrder`, `onFieldResidualOrder`, `onSideResidualOrder` and their sub-orders,
plus `duration`. Only what a handler *does* is a table entry.

Modelled: weather damage with its type immunities, the burn, poison and toxic chip with toxic's stage,
Leftovers, Black Sludge, Grassy Terrain's heal, and the duration tick for anything that carries one —
which is what counts down the screens, Tailwind, Trick Room, the terrains and the weathers without any
of them declaring a handler. Magic Guard, Sand Veil, Sand Rush and Snow Cloak came out of the inert
lists to decline what they decline; Healer is refused, because in doubles it is a branch over an ally.

Three things came with it. **A duration is ticked by the handler slot itself** and reaching zero ends
the effect *instead of* running its callback — a sandstorm on its last turn subsides without dealing
damage. **The residual step does not run at all when a replacement is owed**, and the turn does not
advance either; `FINDINGS.md` records why, and that both halves were wrong before the whole-snapshot
comparison named them. **`resolve` now opens a condition in the state the generation gives it**, so a
spec'd Reflect carries `duration: 5` and a spec'd toxic carries `stage: 0`; sleep is refused, since it
starts in one of three states and the spec has to say which. That deleted the hand-written
`{duration: 2}` the crit scenarios were carrying.

Verified by comparing the whole snapshot against an exhaustive enumeration of the sim across 29
scenarios. Twenty perturbations, eighteen confirmed to fail. The two that do not are recorded in
`FINDINGS.md` rather than papered over: residual speed order is unobservable while every modelled
residual reads only its own holder's HP, and so is skipping a Pokémon that fainted mid-step. Two more
survived a first pass and drove two new scenarios — sub-order needed a heal meeting a damage on one
Pokémon, and the heal cap needed a holder within one Leftovers tick of full.

`src/mechanics/status.test.ts` came with it: the type-immunity table had been written down rather
than derived, and it is now scanned out of the sim's type chart by a test — the weather half this step
added and the status half C2.7 has been relying on. Two perturbations, both confirmed to fail.

*Still unmodelled, and not silently:* Leech Seed and the other source-reading residuals, the orb and
barb items, Speed Boost and the rest of the residual abilities, and berries. All refuse.

### C4 — targeting

**Done 2026-09-13.** It lives in `src/turn/target.ts` (what a move aims at) and
`src/turn/conditions.ts` (what a move sets when it gets there). `ActionSpec.target` stopped being a
default and became an assertion.

`targeting(battle, place, move)` returns a `Target` — slot, side or field — and the separate list of
Pokémon **Pressure** reads, which the sim keeps separately and this did not. `AIMS` classifies every
`move.target` the dex declares, checked against a scan, and three are refused by name rather than
defaulted: `adjacentAlly` (singles has none), `allyTeam` (a party, not a side) and `scripted`. Doubles
refuses outright at this layer, which is the first place the boundary is stated rather than implied.
`attacked()` is the one narrowing point from a `Target` to a Pokémon, so accuracy, crit, damage, the
hit count and the hit loop all get the resolved slot and a side- or field-targeting move cannot reach
them.

`src/turn/conditions.ts` is what that unlocks: a status move whose only declared effect is a
`sideCondition`, `pseudoWeather`, `terrain` or `weather` now lands it, on the duration the generation
gives it. Reflect, Light Screen, Aurora Veil, Safeguard, Mist, Tailwind, the terrains, the weathers,
Trick Room, Gravity, Stealth Rock and Sticky Web all work; a second use fails without resetting the
clock, and the three rooms toggle off instead. Spikes and Toxic Spikes are refused (they count layers
in state the data layer strips), so are Quick Guard and Wide Guard (a stripped handler), and so is any
setting move that also does something else — Chilly Reception's switch, or a damaging move carrying a
setting.

*Done means, and now is:* the target is derived from `move.target`, an illegal declared target refuses,
a side- and a field-targeting move each have somewhere to land, and **Pressure charges Splash one pp**.

Verified across 18 whole-snapshot oracle comparisons for the settings and two for Pressure, plus unit
assertions on the resolution itself. Nineteen perturbations, all nineteen confirmed to fail — two only
after the scenarios were sharpened, since resetting a fresh clock to the value it already has is
indistinguishable from failing.

**Three silent wrong answers were found on the way, and all three are closed.**

*Eighteen damaging moves carry their own `onBasePower`.* `VARIABLE_POWER` was derived by scanning for
`basePowerCallback` alone, which misses Facade, Brine, Venoshock, Knock Off, Solar Beam, Psyblade and
twelve more — every one answered a plausible number with its multiplier missing. The scan now reads
`basePowerCallback || onBasePower` and the list went from 53 to 71 refusals. `FINDINGS.md` records why
nothing caught it.

*Seven conditions could stop a move before it was used, and none did.* `onBeforeMove` was recorded as
a limit on comparison; it is a live wrong answer, because a spec can put the status on the side that
acts. A paralysed Blissey was projected at probability 1.0 where the sim weighs 0.75 — the whole
full-paralysis branch was absent. `src/turn/prevent.ts` refuses for `par`, `slp`, `frz`, `confusion`,
`flinch`, `taunt` and `gravity`, each with the predicate that makes it exact, against a scan of the
tables. **Modelling them is the obvious next step** and is what the milestone's held-out `onBeforeMove`
note was really pointing at.

*Magic Room and Wonder Room were inert and are invisible to the census*, the same way Air Balloon was:
one works through `ignoringItem`, the other through an `onModifyMove` no hook signature scans. Both
refuse now.

*Also closed here:* three moves that work out what they aim at (Curse, Expanding Force, Tera Starstorm)
are refused against a dex scan, and `resolve` and the setting step now share one `fresh(gen, id)` so
what a condition carries when it appears is decided in one place.

*And then the class itself was closed.* **C4.5 — the scripted-move sweep, done 2026-09-13.** Three
instances of one shape had turned up by accident, so the obvious scan finally got run: every gen 9
move carrying a handler function of its own, put through `executeMove`. 209 moves carry one; **56 were
answered**, and only four of those legitimately. The other 52 included Freeze-Dry, Weather Ball,
Thief, False Swipe, Sucker Punch, Brick Break, Blizzard in snow and every two-turn move.

`SCRIPTED` in `src/turn/variant.ts` names all 205, derived from the dex by a test, and `resolvedMoves`
refuses on it. `src/turn/scripted.test.ts` asserts the property rather than the list — it sweeps every
handler-carrying move and requires the only ones answered to be the four the engine genuinely reads
(Splash and Celebrate print a message; High Jump Kick and Supercell Slam crash, which `selfEffects`
already handles). Four perturbations, all four confirmed to fail. `FINDINGS.md` has the table of what
was missing and the note that the ability/item/condition half of the same shape is still open.

*Before that, one more of the same class:* **Grassy Glide** carries an
`onModifyPriority` worth +1 on Grassy Terrain, which the data strips, so it was ordered on a reported
priority of zero — measured at 221 hp where the sim has 341. It is the only gen 9 move with either
priority handler and is refused against a scan for both. That makes three instances of one shape — a
move modifying a value the engine reads off the data — and `FINDINGS.md` records what would close the
class rather than the instances.

*Still refused, and named:* spread damage, redirection and position go with doubles. Everything
`onTryHit` covers — the absorb abilities, Protect — and everything a berry or `onUpdate` does, are
still outside.

### C5 — what stops a move before it is used

**Done 2026-09-14.** C4 found seven conditions that could stop a move and refused all seven; this
answers five of them and turns the other two into a refusal of a different kind. It lives in
`src/turn/prevent.ts` behind a new `prevent` hook, and it moved the pp step: the sim runs `BeforeMove`
**above** `deductPP`, so a move full paralysis stops costs nothing, which the old order got wrong.

`executeMove` is now the sim's `runMove` rather than its `useMove` — the before-move step, then pp,
then the move — so nothing a caller can reach skips the step. `ppCost` moved with it, and
`projectTurn` is one call thinner.

Modelled, each a branch and a state write: **paralysis** (a quarter), **sleep** (the counter down one,
two under Early Bird, waking at zero, and the sleep-usable moves passing through), **freeze** (a fifth
to thaw, and a `defrost` move thaws outright), **flinch**, and **confusion** — the counter down one,
then a third of the time a 40-power typeless physical hit on its own user, off its own Attack and
Defence with the sim's own 16 rolls. That hit goes through the same endurance chain a move's damage
does, so a Focus Sash answers it.

**Taunt, Gravity and Assault Vest are a different shape and refuse.** All three work through
`onDisableMove`, which is a *selection*-time rule: a Pokémon already taunted at the start of the turn
could never have chosen the status move in the first place, and the sim's own validator would reject
the choice. Answering a branch there would be answering for a battle that cannot exist, so the
declared action is refused instead. The check runs over every interferer before any branching, because
a stopper earlier in the chain would otherwise hide it — a flinched *and* taunted Pokémon must still
refuse.

The ordering is read from the generation, not written down: `@pkmn/data` keeps `onBeforeMovePriority`,
and the step sorts by it and refuses a tie rather than picking one. Nothing in gen 9 ties, which is
why the refusal is cheap.

`resolve` grew the other half of C3's opening-state rule: a **volatile** that starts in more than one
state now has to be named, so a bare `confusion` refuses the way a bare `slp` already did. The oracle
needs it — `addVolatile` rolls the counter itself, and the read-back check catches any state the spec
did not set.

Verified by comparing the whole snapshot against an exhaustive enumeration of the sim across twelve
scenarios, plus the pp share of a full-paralysis turn asserted directly. Nineteen perturbations, all
nineteen confirmed to fail — one of them only after its scenario was sharpened, since the Focus Sash
case was first written on a Pokémon whose own confusion damage could never reach its hp. The
nineteenth is the census itself: marking Taunt inert for `prevent` makes `census.test.ts` name it, so
the scan that was supposed to catch this whole class for the new hook is shown to work rather than
assumed to.

*Still refused, and named:* Truant and Gorilla Tactics (neither is in the tables), the recharge turn,
Choice lock, and every two-turn move, which `SCRIPTED` already covers.

## Phase D — the bar

### D1 — refusal and reachability

An unsupported move, ability or item **raises**. `dmg` refused unsupported moves thoroughly and
silently no-opped unsupported abilities and items, which is how 68 abilities came to do nothing
quietly. Move-calling moves — Metronome, Sleep Talk, Assist, Copycat, Mirror Move, Me First, Nature
Power — are refused by name, permanently.

**The named refusal is done, 2026-09-14.** `CALLING` in `src/turn/variant.ts` holds the three of those
seven that gen 9 still has — Metronome, Copycat and Sleep Talk; the other four are `Past` and are not
in the generation at all — and it is derived from the dex by a test that scans handler source for a
`useMove(` call rather than remembering the list. They were already refused as handler-carrying moves;
what they get now is a message that says the refusal is permanent, because the move that resolves is
drawn from a pool at runtime and the input model stops applying. The general refusal would have let a
future supported-move sweep quietly pick them up.

**The reachability assertion is done, 2026-09-14**, and the declaration it needed came first.
`CONSULTED` in `src/mechanics/consult.ts` gives every hook an ordered list of `{role, sites}` — role
being who is asked (`self`, `attacker`, `target`, or the field) and site being where the answer is
carried (ability, item, status, volatile, side condition, weather, terrain, field condition). Every
step now walks that declaration through `consultedBy` (one side) or `consultedIn` (an engagement)
instead of composing `borneBy`/`ownConditions`/`onField` by hand, so the declaration is not a
description of what the steps do — it is what they do, and cannot drift from it. Asking for a
two-sided hook from one side, or a one-sided hook from an engagement, throws rather than quietly
answering half of it.

The declaration replaced two more hand-rolled enumerations of the same vocabulary: `prevent.ts` had
its own `Site` union and `borne()`, and three narrow reads — `ignoresBoosts`, `neverMisses`,
`suppressesSecondary` — had each hand-restricted themselves to borne sites. All of them derive now,
and every oracle scenario still matches exactly.

`src/mechanics/reachability.test.ts` is the assertion: for each entry in the tables, for each hook it
declares, some step must consult a site that entry can sit at. Where an entry can sit is derived from
the dex rather than remembered — `sitesOf` in `src/test/census.ts` reads `effectType` for statuses,
weather and terrain, and scans what moves, abilities and items *set* for the rest, so a condition is
classified as a side condition because Reflect sets one.

*Shown to bite two ways,* because a sweep that finds nothing is otherwise indistinguishable from a
sweep that looks at nothing: a synthetic side condition declaring `hits` is named (only the attacker's
borne sites are consulted for it), and narrowing the real `residual` declaration to borne sites alone
names six weather and terrain conditions the tables already hold.

Its known limit stands: it does **not** catch `heatproof`, which declared a consulted hook read from
the wrong side. Polarity is not checkable from data; the differential sweep is what catches that.

### D2 — the mod test

**Done 2026-09-14.** It lives in `src/test/mod.test.ts`, on a `src/test/mods.ts` that registers one
mod with **both** dexes at once — `@pkmn/dex` for the `Generation` the projector is handed, `@pkmn/sim`
for the oracle — and hands back the `Generation`. `src/test/control.ts` was doing that by hand and now
uses it.

The mod raises Tackle from 40 base power to 140 and changes nothing else. The projector hits 3.4 times
harder with no code change, every other move and the stock generation are untouched, and — the claim
that matters — **the whole-turn comparison against the sim still holds exactly under the mod**, which
it can only do because the sim applied the same change from the same data independently.

That comparison is shown to bite by a test rather than a note: handing the projector the *stock*
generation while the oracle runs the mod has to fail, and does.

A mod that changes a move's base power changes the answer with no code change. Without a test in that
shape, "generation-flexible" is an intention.

### D3 — the golden scenario, and proving it bites

**Done 2026-09-14.** It lives in `src/test/golden.test.ts`, and the comparison it uses stopped being
approximate to get there: `turnDifference` compared `number`s within `1e-12`, and now compares the
`Rational`s both sides already had. That is not only the golden scenario's bar — **every** oracle
comparison in the repo is exact now, which is around a hundred scenarios, and all of them still pass.
A mismatch reports `161/1280` against `161/480` rather than two decimal expansions.

The scenario is one named two-sided turn where the order is load-bearing: a level 50 Garchomp puts
Reflect up, and the Blissey that moves after it lands a Body Slam **through the screen it just set** —
so the damage, the crit branch, the sixteen rolls, the 30% paralysis, Rough Skin answering the contact,
and then a residual step with a burn chip, two Leftovers, the sun ticking and the screen's own clock all
come out of one call. 22 outcomes — fewer than the branches, because the ones that reach the same state
merge — weights that sum to exactly one, and paralysis at exactly 3/10.

Two perturbations, both confirmed to fail: the screen's multiplier (which moved a state from 161/1280 to
161/480) and the burn chip's fraction (which invented a state the sim never reached).

*Chosen for what it costs, too:* the oracle is the expensive half — the projector answers this turn in
under a second and the exhaustive sim walk is the other three. A first draft with a damaging move on
**both** sides ran 2,048 leaves and took two minutes on its own, which is not a test anyone will keep
running. `FINDINGS.md` records the measurement.

*Harness properties, or it silently passes:* compare probabilities not counts, and sort keys. The
rounding rule that used to sit here is gone: with exact rationals on both sides there is nothing to
round, and a tolerance is only an invitation to pass.

## What is not in this milestone

Switching, on-entry abilities, doubles, move-calling moves, uncertainty over sets, and any product
query over a projection. Chaining past one turn works as far as no line needs a replacement sent in; a
faint ends the useful part of that line. Hazards can be *set* since C4 — nothing ever switches into
them, which is the same boundary.

Doubles staying out did **not** put targeting out with it — C4 is done, and `targeting()` is now the
one place that says so out loud, refusing a side with more than one active. Spread damage, redirection
and position go with doubles and stay here.

What C4 turned up and could not finish was `onBeforeMove`, and C5 closed it: paralysis' quarter,
freeze's thaw, the sleep counter, confusion and flinch are branches now, and Taunt, Gravity and
Assault Vest refuse the declared action instead, because what they really do is take the move out of
the request.

Performance work is also out. `FINDINGS.md` has the profile in order — allocation by a mile, then
hoisting, then key length — and the rule that governs it: measure first, re-profile after every
change, and judge by total work removed rather than the line improved. None of that applies until
there is a correct answer to make faster. Index by participant from the start anyway; it is cheap now
and expensive to retrofit when doubles arrive.
