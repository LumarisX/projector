# Consolidation — the pass over what milestone 1 built

Milestone 1 is complete: one two-sided turn, matching a forced-branch `@pkmn/sim` run exactly. This is
the pass before the next capability, over the code that got there — the changes that are cheap now and
expensive once switching, doubles and a product surface are on top of them.

Like `MILESTONE-1.md`, this sequences work and says what each step must prove. It does **not** prescribe
an internal design, and nothing here should become an architecture doc. Every measurement below was
taken on 2026-09-14 against the CJS build on an idle machine, best-of-5, and re-taken on 2026-09-15.

**The pass is complete as of 2026-09-15.** P1, F2, C2, C3, C4, C1, R1, P3 and F1/F5 landed; P2 was written,
measured and rejected; F3, F4, R3 and P4 are deferred until something consumes a projection. Read the
**Order** section at the bottom for what that leaves. Each item below keeps its original text after the
outcome, because what an item was written on is usually more useful than what it became — three of them
turned out to rest on something that was not true.

## The baseline, measured

`projectTurn` on a whole two-sided turn, and the oracle that checks it:

| | |
| --- | --- |
| turn: hit + setup, 1v1 | 1.2 ms, 14 outcomes |
| turn: hit + setup, 6v6 | 1.6 ms, 14 outcomes |
| turn: multi-hit + setup, 6v6 | 685 ms, 414 outcomes |
| turn: both sides attack, 6v6 | 14.0 ms, 261 outcomes |
| golden scenario, projector | 8 ms, 22 outcomes |
| golden scenario, oracle | 1,725 ms, 3,200 leaves, 3,236 runs |

Two things fall out of that table before any change is made.

**The oracle's cost is inherent, not wasteful.** It spends 3,236 runs on 3,200 leaves — 1.01 runs per
leaf — so there is no redundant probing to remove. Each run is 0.65 ms, of which construction is 0.24 ms
and the turn itself the rest, and the prefix replay cannot be skipped because the branch points are
*inside* `makeChoices` where no snapshot can be taken from outside. Oracle cost is therefore a function
of leaf count alone, and scenario richness is bought with test seconds. Choose scenarios by leaf count;
do not try to optimise the walk.

**The profile has moved since it was last recorded.** Self time on the 6v6 multi-hit turn:

| | |
| --- | --- |
| `accumulate` | 35.7% |
| `certain` | 18.8% |
| garbage collector | 8.2% |
| the key memo (`identity.ts`) | 7.9% |
| `finish` | 3.2% |
| `secondaries` | 3.0% |
| `flatMap` | 2.4% |
| `keyEncoder` | 2.0% |

`certain` at 18.8% is new and is the subject of the first item. `FINDINGS.md`'s rule still governs
everything in this section: measure first, re-profile after every change, judge by total work removed
rather than by the line improved.

**Re-profiled 2026-09-15, after P1, F2 and P3**, same scenario, self time as a share of JS time:

| | |
| --- | --- |
| garbage collector | 32.2% |
| `ArrayPrototypeJoin` — building a key | 10.1% |
| `finish` | 8.7% |
| `Map` churn (`set`, construct, lookup, `WeakCollectionSet`) | ~19% |
| `flatMap` | 4.7% |
| `join` + `convolve` — labels | 6.8% |
| `gathered` (`consult.ts`) | 3.4% |
| `accumulate` | 3.4% |

**The shape of the cost has changed completely, and it changes what is worth doing.** `certain` is gone,
which is P1 working. `accumulate` fell from 35.7% to 3.4% — it was never the cost, it was where the cost was
being *charged*, and moving `map` off it moved that. What is left is not one hot function: it is **allocation
and keying**, a third of the time in GC and a tenth in string-joining keys.

That is why P2 and P3 both measured flat. Neither removes an allocation the turn actually needs — the hot
loop changes HP on every hit, so every copy is real. **The only remaining item that attacks what the profile
now shows is P4**, interning the vitals key, and it is deferred with the scope carrier. Treat the
performance pass as finished until then, and do not spend more on items chosen against the old profile.

## P1 — `map` should not go through `certain` — **done 2026-09-15**

`map` was `flatMap(distribution, key, value => certain(step(value), key))`, so every outcome allocated a
one-entry `Distribution`, and `flatMap` then paid LCM, weight scaling, a label join and a GCD pass to put
it back. None of that could do anything: the child always totals one. Accumulating directly is four lines.

**Measured on the same machine, before and after, best-of-5:** 666 ms → 556 ms on the 6v6 multi-hit turn
and 13.9 ms → 11.3 ms on the both-attack turn, a 1.20x and a 1.23x, with outcome counts identical
(14, 14, 414, 261) and all 588 tests green.

*The equivalence is exact, not approximate.* With a child that always totals one, `flatMap`'s `common` is
1, its `scale` is 1, and `join(parent, NO_LABELS, weight, 1n, 1n)` returns either `NO_LABELS` or a copy of
the parent's marginals — which is what accumulating the parent's labels directly produces.

## P2 — `flatMap` should notice a child that never branched — **tried 2026-09-15, measured, not kept**

The same waste one level up: most steps return `certain(...)` because nothing branched — a fainted
target, an attempt that was not stopped, a residual with nothing to do. `flatMap` pays the full LCM,
scale and join machinery for each. The fast path was written: when a child's outcome carries no labels and
its scaled weight is one, `join` provably returns a copy of the parent's marginals, so the parent's own
labels can go straight to `accumulate`.

**It bought nothing.** Best-of-25 on the both-attack 6v6 turn: 11.04–11.29 ms without it, 10.90–11.23 ms
with it; medians 11.86–12.14 against 11.95–12.31. The two ranges overlap. It was reverted rather than kept,
because a subtle condition on weights and label counts is a permanent tax on reading `flatMap` and there is
no measurement to pay for it.

*A warning about how this was nearly mismeasured.* The first A/B stashed `distribution.ts` to get a control,
which reverted **P1 as well**, and reported a 1.25x that was entirely P1's — the "without" number landed on
the pre-P1 baseline almost exactly. A control has to remove one change, not one file.

## P3 — the `with*` helpers should preserve identity when nothing changed — **done 2026-09-15, and it is not a speedup**

`withHp` returned the same object when the HP was unchanged; `withStatus`, `withVolatiles`, `withBoosts`,
`withPp`, `withConditions`, `withWeather`, `withTerrain`, `withPseudoWeather` and the three battle-level
helpers always allocated. All of them now return what they were given when nothing moved.

**Outcome counts are unchanged** — 14, 14, 414, 261 — which is the thing this had to prove, because a merge
that silently stops happening shows up as an outcome count that moves.

*It is kept for consistency, not for speed.* 558.9 ms against 556.2 ms on the multi-hit turn and 11.2 ms
against 11.3 ms on the both-attack one: no change. The reasoning this item was written on — that a needless
allocation is also a fresh key build — is sound but does not apply where the hot loop is, because there the
HP genuinely changes on every hit and the allocation is real work. What justifies keeping it is that
`withHp` and `withoutCondition` already behaved this way and the rest of the family did not, and an
immutable helper that returns its input unchanged is observationally identical to one that copies it.

## P4 — interning the vitals key, scoped to a projection

`accumulate` is 35.7% of runtime and hashes a ~1,600-character string on every `Map` get and set.
`FINDINGS.md` already names interning as the one real lever left and already says why it is not done:
interning must be by value, a module-level table is an unbounded cache that never frees, and the table
has to be scoped to a projection first.

That scoping question is the actual work: what object, if any, owns a projection while it runs. It is an
internal question — it does not wait on the spec boundary, which is now deferred — and `R2` asks it too,
since per-outcome provenance has to be scoped the same way. Until it is answered this item stays open on
purpose; a leak in a long-running server is a worse outcome than a slow projection.

## F1 — one addressable vocabulary for where an effect sits — **done 2026-09-15, with F5**

`src/state/where.ts` is the whole of it: a `Where` — a site plus its address — with `readAt`, `writeAt`,
`clearAt` and `holdsAt` over it. **The switch over the eight places a condition can live now exists once**,
in that file, instead of in four.

| | |
| --- | --- |
| `residual.ts` | its own `Site` union and `held` / `stored` / `lifted` are gone; `Residual.site` is now `Residual.where` |
| `prevent.ts` | `carried` / `rewritten` / `cleared` collapse to the shared ops behind one `addressOf` |
| `turn/conditions.ts` | `sets` keeps only what is its own — the layer refusal, the already-present rule and the room toggle — and addresses through `Where` |
| `secondary.ts` | `afflicted` is one `writeAt` |

**101 lines replacing 217**, and every scenario unchanged: 41 suites, 858 tests, including the duration
ticks and both toggled rooms.

*F5 came with it and was most of the way there already.* The engine indexed by participant everywhere that
reads state — `places`, `vitalsAt`, `actionAt`, `orderingKey` — but the *storage* addresses did not: only
`residual.ts` carried a `Participant`, while `prevent.ts` and `secondary.ts` passed a scope-relative site
with the place alongside it. Every borne address is now a `Borne`, which is a site plus a participant, so a
position is already in the address doubles will need.

*The scope-relative `Site` in `mechanics/consult.ts` stays, and is not the same thing.* It says what *kind*
of place a hook is consulted from, relative to a scope; `Where` says *which* place, absolutely. Keeping them
apart is the reason this item existed.

## F1 — the original item

D1 gave the *consultation* half of this a single vocabulary. The *storage* half still exists three and a
half times:

| | |
| --- | --- |
| `residual.ts` | its own `Site` union, plus `held` / `stored` / `lifted` |
| `prevent.ts` | `carried` / `rewritten` / `cleared`, status and volatile only |
| `turn/conditions.ts` | `sets`, for side conditions, weather, terrain and field conditions |
| `secondary.ts` | `afflicted`, for status |

Each is a switch over the same eight places a condition can live, and `mechanics`' `Site` cannot serve
them because it is scope-relative — it says *what kind of place*, never *which side or position*. One
addressable `Where` (a site plus its address) with read, write and clear operations collapses all of it.

The return is not tidiness. Doubles needs positions in those addresses, switching needs conditions that
survive a slot change, and every divergence between three copies of the same switch is the bug class
`FINDINGS.md` opens with. Doing this before either capability lands is the difference between one change
and three.

*Must prove:* every residual, before-move and condition-setting scenario unchanged, including the
duration ticks and the two toggled rooms.

## F2 — state updates should preserve the battle they were given — **done 2026-09-15**

Twenty-nine sites wrote `{...battle, ...withVitalsAt(battle, place, vitals)}`. The spread was there
because the `with*` family returned `BattleState`, which drops `commitment`, so every caller rebuilt it.
`withVitalsOf`, `withVitalsAt`, `withSideVitals`, `withField` and `withTurn` are now generic over
`T extends BattleState` and spread the state they were given, which removed all twenty-nine spreads and
one allocation each, and removed the chance of a caller forgetting the spread and silently losing the
pending action. Outcome counts and the whole suite unchanged.

## F3 — `gen` out of the spec boundary: deferred with R3

`BattleSpec` holds a live `Generation`, so a spec cannot round-trip through JSON. `COMPARISON.md` lists
this as blocking an HTTP endpoint, a cache and sharing a projection by link; it is also load-bearing for
the belief-and-inference direction, where a spec has to survive a trip to storage and back. The boundary
wants a generation number plus a caller-supplied dex, resolved once.

**Deferred 2026-09-14**, because every one of those justifications is now later work — see `R3`. With no
consumers, the change costs the same later as it does now, which is the reasoning already accepted for
`F4`. Revisit with the first consumer.

## F4 — the public surface: deferred, deliberately

`src/index.ts` is `export *` over three barrels plus a hand-maintained list of eighty names from
`state`, so `keyEncoder`, `gcd`, `INERT`, `hitsKey` and `withVitalsOf` are all public API today.

**Decided 2026-09-14: not now.** What the API should be is a question the features answer, and guessing
it before switching, doubles and the analysis layer exist would mean designing a boundary around code
that does not exist yet. The cost of waiting is also close to zero here, which is what makes the deferral
cheap rather than optimistic: **nothing consumes the package** — neither sibling repo lists it as a
dependency or imports it — and the version is `0.0.0`, so "breaking change" is a theoretical cost, not a
live one. `COMPARISON.md` calls this live because the package is installable from GitHub; installable is
not the same as installed.

*The free hedge, worth taking now:* say in the README that the surface is unstable until there is a
first release. One line, and it retires the whole worry until a consumer exists.

*Revisit when the first consumer appears* — that is the moment the answer becomes knowable and the cost
becomes real, and it is the same moment.

**One part of this is not an API question and does not wait.** `export *` over barrels makes name
collisions a compile error in `src/index.ts` rather than something the barrels prevent: adding `Consulted`
to `mechanics` during D1 broke the build because `turn` already exported that name, and that recurs as
the tables and steps grow. Explicit barrel exports fix it and have nothing to do with deciding what is
public.

## F5 — index by participant

Flagged in `MILESTONE-1.md` as cheap now and expensive to retrofit when doubles arrive. It touches the
same code as `F1`; do them in one pass.

## C1 — a differential scenario per supported mechanic — **done 2026-09-15**

The strongest item on this list, and the one that makes the largest outstanding work — coverage — safe to
do quickly.

**All 141 entries are covered**, in `src/test/scenarios.ts`, swept by `src/test/differential.test.ts`. The
sweep runs in **23 seconds** and took the suite from 588 tests to 851. Each entry carries one minimal
`BattleSpec` and falls into one of five standings, every one of them asserted rather than assumed:

| | |
| --- | --- |
| the ordinary case | the turn matches the sim exactly, **and** removing the entry from the battle changes the projection |
| `inert` | the turn matches, and removing the entry changes nothing — with the reason it cannot matter recorded |
| `refuses` | the battle cannot be answered at all, and the refusal message is the one recorded |
| `mismatch` | the difference from the sim is known, is exactly the one recorded, and is still there |
| `awaits` | no scenario can isolate it yet, with why |

*The sensitivity half is the part that was not in the original plan and is the half that earns its keep.*
Containing an entry proves nothing; the sweep strips the entry out — swapping an ability for a neutral one,
dropping an item, filtering a condition out of the side or the field — reprojects, and compares against a
snapshot with the entry's own name redacted, so only its *effect* counts. A refusal on either side counts as
a change, which is how Skill Link-shaped entries would have been caught had their leaf count allowed one.

*It bites, proven twice.* `multiscale` flipped from `defending` to `attacking` fails the sweep;
`victorystar` flipped from `sourceAccuracy` to `accuracy` — an ability with no other test in the repo —
fails the sweep while the census and the reachability assertion both still pass. `FINDINGS.md` records
what the first attempt at the multiscale proof got wrong, which is the more useful half.

**Three things came out of the first run**, all in `FINDINGS.md`: Levitate was a silent wrong answer and is
fixed, three choice items leave a state the sim disagrees with and are pinned, and five items in the table
do not exist in gen 9 at all.

The reachability assertion proves a declared hook is consulted. The census proves a dex handler is not
silently inert. **Neither can catch a hook read from the wrong side**, which is the `heatproof` class and
the most expensive bug this project has had. Only a differential run against the sim catches that.

Today's ~100 oracle comparisons are organised by *step*, not by mechanic, so nothing can answer "has this
ability ever been compared against the sim?" for any of the 72 supported abilities, 32 items or 37
conditions. Add one minimal scenario per table entry and a test that every entry has one.

*The cost is affordable, measured:* the golden scenario's 3,200 leaves cost 1.7 s, so a minimal
single-move scenario at ~32 leaves is roughly 20 ms, and 141 entries is a few seconds. Keep the scenarios
minimal deliberately — one branch point each is enough to catch polarity, and leaf count is the only
thing that costs.

*Must prove:* that it bites. Flip a supported ability to read the wrong side, confirm the sweep fails,
revert — the same discipline the mod test and the golden scenario already use.

## R1 — random scenarios, not only named ones — **done 2026-09-15**

`src/test/generate.ts` draws a whole battle and `src/test/generated.test.ts` sweeps 96 seeds against the
oracle in **18 seconds**, taking the suite to 41 files and 858 tests.

**Its pools are the C1 registry**, not a second list: an ingredient is drawable only if its coverage entry
has a plain, sensitivity-proven scenario — never one marked `inert`, `refuses`, `mismatch` or `awaits`. The
two cannot drift, and anything C1 has not settled cannot appear in a generated battle.

*What it found, in a day:* seven defects, two of them the `heatproof` class — `modifySTAB` and `basePower`
were consulted from **both** sides, so a defender holding Adaptability raised the attacker's STAB.
`FINDINGS.md` carries all seven and the argument for why C1 could not have caught the last two.

*It finds a planted defect, proven:* re-plant the STAB polarity bug and the per-mechanic sweep passes while
the generated sweep fails on seed 90.

*The half that nearly did not work is worth reading before touching it.* Uniform sampling caught the planted
bug **zero times in two hundred seeds**. What fixed it was stratifying each side's ability and item by the
seed so consecutive seeds cover the pools rather than colliding, biasing half the draws toward a same-type
move, and making three draws in four one-sided so each seed costs a seventh as much. `FINDINGS.md` has the
reasoning; the short version is that a generator's worth is coverage per second, and uniform sampling over a
product of large pools has almost none.

## R1 — random scenarios, not only named ones (the original item)

Read back out of `dmg` on 2026-09-14, and the best thing in it. Its `src/test/helpers/random.ts`
generates a whole random battle — generation, game type, field, both sides, the move — and `verify()`
checks it against the sim. `INHERITANCE.md` never listed it, so it was never retrieved.

Every differential scenario here is hand-written, which means the corpus covers exactly what someone
thought to name. `heatproof` was invisible for the same reason. C1 fixes the per-mechanic half of that;
this fixes the half where the bug is in a *combination* nobody wrote down.

Take the shape, not the code. `dmg` sampled a thousand sim battles per state because it could not
enumerate; this repo can, so a generated scenario should be enumerated exhaustively and compared
exactly, and generated only from what is currently supported — a generator that produces refusals is
a generator that tests nothing. Keep leaf count low by construction, for the reason the baseline
section gives.

*Must prove:* that it finds a planted defect. Perturb a modifier, run the generator against a fixed
seed, confirm it fails, revert.

## R2 — what circumstances lead to a leaf

Wanted (2026-09-14): an end user reading a projection will ask what had to happen to end up in a given
state. That is close to `dmg`'s `Relevancy` but it is not the same question, and the difference decides
how it gets built.

| | |
| --- | --- |
| **sensitivity** — `dmg`'s `Relevancy` | which inputs the calculation consulted; would changing this input change the answer. A property of the *calculation*. |
| **provenance** — what is actually wanted | given that the battle ended here, what happened on the way. A property of the *outcome*. |

**Provenance runs straight into the merge rule, and the collision is the answer rather than a problem.**
Outcomes merge on resulting state and never on path — that is the correctness mechanism, not an
optimisation — so a leaf is a *set* of paths and there is no single story to tell about it. What can be
told is a distribution over causes: of the probability mass that ends at 3 HP, what share crit, what
share was the burn tick, what share needed the Sash. That is a better answer than one path anyway, and
it is the honest one.

**The machinery already exists and is already proven to survive merging.** `labels` are per-axis
marginals that ride *inside* a merged outcome, and `hits` and `crits` are carried that way today.
Generalising means declaring more axes — missed, crit, item consumed, secondary landed, full paralysis —
and exposing the marginal per outcome rather than only per distribution. Three constraints come with it,
all already recorded in `FINDINGS.md`: a label must **never** key a state or merging stops working; axes
convolve across both sides, so a turn-wide axis is what you get; and each axis multiplies the label maps
that `join` and `copyLabels` already show up for in the profile. Declare few axes, deliberately, and do
not label the sixteen damage rolls.

**Sensitivity is then nearly free, and does not need `Relevancy`'s machinery.** `dmg` threaded a
provenance tracker through every context to answer it. Here a whole turn projects in single-digit
milliseconds, so "does the crit matter" is answerable by projecting twice — once with the branch pinned —
and comparing the two distributions. Re-projection answers the question `Relevancy` was built for
without a tracker touching every consult site. Decide between the two before building either; do not
port the tracker by reflex.

This is a capability rather than a cleanup, so it lands in the next milestone. It is here so that it is
chosen.

### Before building it: agree on the examples

**Do not start this from the description above.** Write the examples out first, agree on them, then
build — the shape of the answer is the whole design, and the golden scenario is actively misleading
about it. Here is what that turn's outcomes carry today, six of twenty-two:

```
chomp 149hp -    bliss 625hp  483/1280   37.73%  hits={1:1449} crits={0:1449}
chomp 150hp -    bliss 625hp  161/960    16.77%  hits={1:644}  crits={0:644}
chomp 149hp par  bliss 625hp  207/1280   16.17%  hits={1:621}  crits={0:621}
chomp 125hp -    bliss 625hp  7/960       0.73%  hits={1:28}   crits={1:28}
chomp 122hp par  bliss 625hp  3/1280      0.23%  hits={1:9}    crits={1:9}
chomp 121hp par  bliss 625hp  1/1280      0.08%  hits={1:3}    crits={1:3}
```

Three things in that dump decide the design, and none of them is obvious from the prose:

**Every marginal here is degenerate.** Each outcome is `crits={0:…}` or `crits={1:…}`, never mixed,
because a crit changes the damage and therefore the resulting state, so crit and non-crit lines never
merge into the same leaf. On this turn the provenance question answers itself — the HP *is* the cause.
The feature only earns anything where **different causes reach the same state**, and the canonical case
is the one the original plan named: a move that kills with or without a crit, where both merge into
`fainted` and the marginal is genuinely mixed. **Any example set that does not include a merge case will
shape this feature around the case that does not need it.**

**The numbers are tallies, not probabilities.** `crits={0:1449}` is a raw weight that means nothing until
it is divided by its own outcome's weight. Whatever a reader sees has to be normalised per outcome, and
that is an API decision, not a rendering detail.

**Blissey is at 625 in all twenty-two.** Everything on that side — burn chip, both Leftovers, Rough Skin,
the sun — is deterministic, so the entire projection varies in two fields of one Pokémon. A useful
end-user view is a marginal over *what actually varied*, which nothing currently computes.

Questions to settle with worked examples in hand, before any code:

- which axes exist, given each one costs on every merge — crit, miss, item consumed, secondary landed,
  full paralysis, and whether roll bands are ever worth it
- what a reader's question is, exactly: "what had to happen to end at 121 HP" against "how much of the
  danger comes from the crit" — those want different outputs
- whether the answer is per-outcome, whole-distribution, or a filter on the support
- what it does across chained turns, where axes convolve turn-wide by construction
- whether sensitivity is the re-projection route or the tracker route, since that choice is what decides
  whether provenance needs to carry inputs at all

## R3 — the text layer: not now

`dmg` parses calculation strings and re-encodes them canonically, which is what makes a link shareable
and a CLI possible.

**Deferred by decision, 2026-09-14**, along with the round-tripping it depends on. Nothing consumes
projections yet, so neither the parse nor the encode has a caller, and building a text format for a
state model that is still growing would fix the format before the state settles.

*It takes `F3` with it, and that is the consequence to notice.* `F3` — taking the live `Generation`
out of `BattleSpec` — was justified by round-tripping, a cache, an endpoint and the inference loop, and
every one of those is now later work. What remains is a cleaner boundary, which is not urgent on its
own, so `F3` drops to the same footing as `F4`: revisit when something consumes a projection, which is
the same moment the text layer becomes worth having. The reasoning is the one already accepted for
`F4` — with no consumers, a boundary change costs nothing later that it does not cost now.

## C2 — one typecheck, not two disagreeing ones — **done 2026-09-15, and it was worse than written**

`tsconfig.build.json` excludes `src/**/*.test.ts` and `src/test`, and the root config inherited that
exclude, so `npm run typecheck` checked none of the tests or the harness. This item assumed `ts-jest` was
checking them instead. **It was not.** `isolatedModules` is on in the build config, which puts `ts-jest`
into transpile-only mode, so no toolchain had ever typechecked a test file — the disagreement was not
between two checkers, it was that there were none.

Dropping the inherited exclude turned up **37 errors** in files the suite had been running green all
along. Thirty-four were one mistake repeated: `new Generations(Dex)`, where `@pkmn/dex`'s `ModdedDex` does
not satisfy `@pkmn/data`'s `Dex` and needs the `as unknown as DexInterface` cast that `mods.ts` and
`bench.ts` already carried. That cast now lives once, in `src/test/dex.ts`, which every suite imports its
gen 9 from. The other three were real: a callback typed `Battle` that receives the `ResolvedBattle`
`projectTurn` produces, and two `getByID` calls passing a raw string where an `ID` is wanted.

*The lesson is the one this document keeps relearning.* A check that is configured but not running looks
exactly like a check that is running and passing. The only evidence either way is making it fail once.

## C3 — make the open items self-reporting — **done 2026-09-15**

`npm run todo` reported unsupported abilities only, and the entries deliberately marked `unreviewed`
appeared in no tooling at all. `unreviewedEntries()` in `test/census.ts` derives them from the tables and
the report now prints every one with the hooks it holds back.

**The list was eight when this item was written and is 23 today** — the boost work and the inert sweep
added fifteen between them, and nothing would have said so. That is the argument for deriving the list
rather than naming it: this paragraph is already out of date and the command is not.

`FINDINGS.md` now opens with a **Still open** index, because it formats a hazard closed years ago exactly
like one that is live.

## C4 — one commented-out line — **done 2026-09-15**

`src/test/runTest.ts` carried a commented-out `width` calculation, against `RULES.md`. Deleted.

## Order

P1 and F2 first — both are mechanical, both are measured or trivially verifiable, and neither blocks
anything. Then C2, C3 and C4, which are an hour together. Then C1, because every mechanic added after it
is cheaper and safer than every mechanic added before it, and **R1 directly after it**: named scenarios
first so a failure points at a mechanic, generated ones second so a failure points at a combination.
Then F1 with F5, then P3 and P2 with a fresh profile each, and P4 once the scope carrier is decided.

**P1, F2, C2, C3, C4, C1 and R1 all landed 2026-09-15**, in that order. The suite went from 39 suites and
588 tests to 41 and 858, all green, and the two sweeps together found **ten** defects in the supported set
— three from C1, seven from R1.

**The gate `COVERAGE.md` put in front of its bulk table work is now open.** Every new entry needs a
scenario in the registry, and the generator will draw it into combinations as soon as it is settled.

**P3 and P2 followed on the same day**, against the fresh profile the baseline section now carries. P3
landed and is not a speedup; P2 was written, measured and reverted. The performance pass is finished until
**P4**, which is the only remaining item that attacks what the profile actually shows, and which is deferred
with the scope carrier.

**F1 landed with F5**, which closes the sequence. **This pass is complete**: P1, F2, C2, C3, C4, C1, R1, P3
and F1/F5 are done, P2 was measured and rejected, and F3, F4, R3 and P4 are deferred by decision until
something consumes a projection. The suite went from 39 suites and 588 tests to 41 and 858.

*What it was for.* Ten defects in the supported set were found and fixed along the way — three by C1, seven
by R1 — of which four were silent wrong answers and two were the `heatproof` class the whole discipline
exists to catch. Switching and doubles can now be built on one storage vocabulary rather than four, with a
sweep that fails when a new table entry has no scenario and a generator that combines every settled entry
against the sim.

Three items sit outside the sequence by decision, all for the same reason — nothing consumes a
projection yet, so none of them costs more later than now: **F4** (the public surface, except its
barrel-export half, which is hygiene and goes with C2), **R3** (the text layer) and **F3** (the spec
boundary, which R3 was the justification for). Revisit all three with the first consumer.

**R2** is a next-milestone capability rather than part of this pass, and is the one to shape early: it
decides what a projection carries, so it shares the scope carrier question with P4.

Nothing here is a new capability. Switching, doubles and the analysis layer are the next milestone, and
this pass exists so that they are built once.

## The hook pass — 2026-11-28

A second, smaller pass after every ability had an entry and before switching, over how hooks are recorded. Four
items, none changing an outcome.

**H1 — one registry for the fields of an entry.** `FIELDS` (`src/mechanics/fields.ts`) names, for every
`Participation` field, the hooks it declares and the hooks that may also read it (`read`, for orders and qualifiers
such as `damageOrder` and `claimsWeather`). It is typed against `Participation`, so a new field does not compile until
it is registered. `declaredHooks` is derived from it and was checked against the old if-chain on every table entry
and every field before the chain was deleted. `consultedBy`/`consultedIn` return `Answering<H>`, the entry narrowed to
the fields of hook `H`, so a field read under a hook that does not name it is a type error. That found three
undeclared reads at once: Gorilla Tactics' `locksAbility` under `self`, Infiltrator under `type`, and Ripen under
`damage`. Helpers that took a consulted entry as a whole `Participation` now take `Answering<H>`, and
`fields.test.ts` fails if one goes back (Neutralizing Gas waking in `restart.ts` is the one reader of whole entries,
and looks them up from the table by id). The call-site helpers and per-field holder roles first proposed were
dropped: the typed consult closes the drift without rewriting the role filters, and moving those would have risked
reordering equal-order modifiers.

**H2 — what a Pokémon keeps when it leaves.** `ON_LEAVING` (`src/state/leaving.ts`) decides every vitals field,
read from the sim's `clearVolatile` and `switchIn`. `outlasting` on an entry names the ability state that survives,
which today is only Battle Bond's `bondTriggered`. Nothing calls `leftField` yet; S1 checks it against the sim first.

**H3 — moves.** Move coverage was already derived in `variant.test.ts` and `scripted.test.ts`; what was missing was
one place that said who performs a hand-modelled move. `PERFORMED` (`src/turn/statusmoves.ts`) holds each one with
the sim handlers it covers, replacing `statusMove`'s chain of id checks and the `GUARDS`, `HAND_MODELLED`,
`ABILITY_MOVES` and `QUEUE_ORDERS` lists, and a test fails if it claims a handler the sim move does not carry. The
status-move performers left `execute.ts` (1,081 lines to 620) for `statusmoves.ts`, with the shared execution
helpers in `execution.ts` and Protean's type change in `protean.ts`.

**H4 — three kinds of quiet entry.** `INERT`, `governedBy('<file>')` and `awaiting('<phase>')`, described in
`COVERAGE.md`. `npm run todo` lists the governed entries and what each switching phase turns on.
