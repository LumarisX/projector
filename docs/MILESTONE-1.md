# Milestone 1 — one two-sided turn, oracle-exact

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

*Still unmodelled, and not silently:* `onDamagingHit` (Rough Skin, Rocky Helmet, Static, Weakness Policy),
`onTryHit` (the absorb abilities, Protect), berries and `onUpdate`, and Life Orb's recoil. Those are the
next step's work — effects pointing back at the attacker, then secondaries — and the census cannot flag
them, because a handler with no hook to be inert *for* is invisible to it. That is this technique's known
limit, the same shape as the reachability assertion's blindness to `heatproof`.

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

### C3 — residuals

Net-new work, not a port — `dmg` declared `onResidual` and never called it. Weather damage, status
chip, leftovers, timer ticks, in the sim's residual order.

*Done means:* the turn ends exactly where the sim's turn ends, and the A1 snapshot matches through
the residual step, not just through the last move.

## Phase D — the bar

### D1 — refusal and reachability

An unsupported move, ability or item **raises**. `dmg` refused unsupported moves thoroughly and
silently no-opped unsupported abilities and items, which is how 68 abilities came to do nothing
quietly. Move-calling moves — Metronome, Sleep Talk, Assist, Copycat, Mirror Move, Me First, Nature
Power — are refused by name, permanently.

Add the reachability assertion: declare which participants are consulted for each hook, then assert no
handler is defined for a hook nothing consults. Note its known limit — it does **not** catch
`heatproof`, which declared a consulted hook read from the wrong side. Polarity is not checkable from
data; the differential sweep is what catches that.

### D2 — the mod test

A mod that changes a move's base power changes the answer with no code change. Without a test in that
shape, "generation-flexible" is an intention. `@pkmn/mods` is already a dev dependency.

### D3 — the golden scenario, and proving it bites

One named two-sided scenario, projected, compared to A3's oracle distribution for **exact** equality —
not a tolerance. One turn sits well inside the six-hit exactness horizon and nothing underflows, so
exact equality is available here for free, and it is the tightest bar this project will ever be in a
position to assert.

Then perturb a constant, confirm the comparison fails, revert. A baseline nobody has shown can detect
a change is worth nothing — and `dmg`'s own oracle shipped with a bug that made a whole class of
comparison silently pass.

*Harness properties, or it silently passes:* compare probabilities not counts, sort keys, and round to
12 significant figures — far tighter than any mechanic-level change, far looser than float noise.

## What is not in this milestone

Switching, hazards, on-entry abilities, doubles, move-calling moves, uncertainty over sets, and any
product query over a projection. Chaining past one turn works as far as no line needs a replacement
sent in; a faint ends the useful part of that line.

Performance work is also out. `FINDINGS.md` has the profile in order — allocation by a mile, then
hoisting, then key length — and the rule that governs it: measure first, re-profile after every
change, and judge by total work removed rather than the line improved. None of that applies until
there is a correct answer to make faster. Index by participant from the start anyway; it is cheap now
and expensive to retrofit when doubles arrive.
