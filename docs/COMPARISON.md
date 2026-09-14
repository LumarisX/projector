# How this differs from `dmg`

A description of the shape the code currently has and how it compares to the frozen predecessor —
what the difference buys, what it costs, and what is still open. Written against `dmg` at `phase 2`
so the comparison is concrete rather than remembered.

**This is not a prescribed design.** `SCOPE.md` holds the decisions and `RULES.md` the disciplines;
those bind. This file records what the code grew into and why, and the last section is open
questions, not commitments. If the code and this file disagree, the code is right and this is stale.

## The two shapes

`dmg` had `State` — a class, the external API — reified into a `Context` for each calculation:
`Context.Pokemon`, `Context.Side`, `Context.Move`, `Context.Field`, each a mutable class whose data
objects *carry their own handler functions*, with a `Relevancy` tracker threaded through and
`toState()` to get back out.

`projector` has layered readonly records and no classes at all. `BattleSpec` is the partial thing a
caller writes; `resolve()` turns it into a `Battle`; a `Battle` is `build` (invariant across every
branch) plus `vitals` (what actually varies) plus `commitment` (the pending action). Behaviour lives
in separate lookup tables — `ABILITIES`, `ITEMS`, `CONDITIONS` — consulted by id. Views (`Scope`,
`Engagement`) are two- and three-field value objects made at consult time, not entity graphs.

## "Decentralised and loosely connected" is half right

Decentralised, yes. Loosely connected, no — the connections moved from runtime to the type system,
and got stronger doing it.

`src/state/role.ts` defines `Classification<T> = {readonly [K in keyof T]-?: FieldRole<T[K]>}`. The
`-?` makes every field required, so adding a field to `PokemonVitals` is a **compile error** until
`src/state/identity.ts` declares it keyed, invariant or telemetry. The equivalent in `dmg` was a
hand-written concatenation in `src/key.ts`; adding a field there compiled fine and silently produced
a key that no longer distinguished two different states, so their probabilities added together. A
wrong answer with no error — the worst failure class a branch engine has.

The same trick appears in `src/test/vocabulary.test.ts`, which forces every field the sim's snapshot
exposes to be given a home in the model, and `src/test/dependency.test.ts` enforces "the sim never
becomes a runtime dependency" as an actual test. Encoding the rules as tests rather than prose is the
strongest single practice in this repo.

`Participation.reviewed` is the third instance: a mechanic must declare which hooks it has been
reviewed for, and `participation()` refuses at runtime for any hook it has not. `dmg` had 68
abilities that silently did nothing.

| | `dmg` | `projector` |
| --- | --- | --- |
| coupling | runtime — entities carry handlers | compile time — data inert, relations checked |
| merge key | hand-written concat | `Classification<T>` mapped type |
| new state field | compiles, **silently mis-merges** | compile error until classified |
| unsupported mechanic | silent no-op | `refuse()` |
| optionality | `item?`, `ability?`, `stats?`, `hurtThisTurn?: unknown` | total types, `\| null`, one defaulting site |
| weights | `number`, tolerance, ~6-hit exactness horizon | `bigint`, exact, no horizon |
| outcomes | `Outcome<T>[]` rebuilt to collapse | `ReadonlyMap<string, Outcome<T>>` |

## What the old coupling bought, and this gave up

Worth stating plainly, because all three are real.

**One-hop ergonomics.** `context.attacker.ability.onBasePower(...)` against
`vitalsAt(battle, place).ability.id` and then a table lookup. Data to behaviour is two hops now, and
call sites are wordier. This is the honest cost of the trade and the legitimate kernel of the
"loosely connected" impression.

**`Relevancy`.** `dmg` tracked which inputs a calculation actually consulted, which is what lets a
result say *this depended on Natural Cure and the rain*. There is no equivalent here. It should be
re-added deliberately when explanations are wanted, not rediscovered by accident.

**Serialisation.** `dmg` had `parse.ts`, `encode.ts` and `State.toJSON`. There is none here. See the
seams below.

## Why the type model is also the performance model

The three properties that make 10⁵ branches viable are all consequences of the shape, not
optimisations bolted on afterwards:

**Merging is eager.** Every `flatMap` collapses outcomes by key as it goes, so cost scales with
*reachable states*, not with branch count. The README's fourteen-outcomes-from-thirty-two is the
whole mechanism in miniature, and `FINDINGS.md` records why it holds in general: every categorical
vital is low-cardinality and `hp` is the only dense axis.

**`build` is shared by reference.** The heavy invariant half — species, computed stats, natures,
move data — is never copied. `dmg` copied 25-field participant objects about 430,000 times in a
single ten-hit resolve, its own #1 measured cost. `withHp` returns *the same object* when hp has not
changed.

**`bigint` removes the horizon.** `dmg` carried a `MASS_TOLERANCE` and an `ExactHorizonError` because
float64 counts leave the exactly-representable range around six hits. That class of problem does not
exist here.

That identity-preservation property is also what made the key memoisation in `FINDINGS.md` work at
all: untouched vitals keep their object identity, so a `WeakMap` hits on eleven of twelve Pokémon
every branch. A design that copied defensively would have had nothing to memoise on.

### Where it still costs

Measured, with the numbers in `FINDINGS.md`: a 2026-09-11 pass took multi-hit resolves 2.1–4.0x
faster, and about 65% of what remains is the key-and-merge machinery — `accumulate` hashing long
string keys, the memo lookups, and GC. The damage path, which used to be visible, no longer is.

The remaining structural lever is that the merge key is a ~1600-char string for a 6v6, concatenated
and hashed on every branch. Interning each distinct vitals key to an integer would fix it, and is
blocked on one design question: interning has to be *by value* to stay correct, so it needs a strong
`string → number` table, and a module-level one never frees. That table has to be scoped to a
projection before it is safe for a long-running server — which is also the natural place for the
branch budget and pruning to live.

## Readability

Immutability throughout, pure functions, explicit refusal over silent no-op, total types with exactly
one defaulting site, narrow modules with explicit barrels, and architecture expressed as tests.

The single most underrated improvement is totality. `State.Pokemon` in `dmg` had eleven optional
fields and two typed `unknown`; every consumer handled `undefined` and re-derived what a missing
value meant, which is the "two types doing four jobs" problem showing up in the type system.
`resolve()` being the only place a default is ever applied means a consumer never guesses — and that
matters more, not less, as more callers arrive.

`ConditionSet` as a sorted array with linear scans is deliberate: n is at most about eight, and the
ordering is what makes the key encoding deterministic. A `Map` would be the reflexive choice and the
wrong one.

The costs are the verbosity noted above, and that `Battle` / `BattleState` / `ResolvedBattle` plus
`select()` is a genuinely subtle distinction — a `Battle` carries the action it is about to take, a
`ResolvedBattle` carries the one that produced it.

## Open questions for opening the core up

Not decisions. Four things that are cheap to change now and expensive later, recorded so they are
chosen deliberately rather than defaulted into.

**The public surface is currently everything.** `src/index.ts` is `export *` over six barrels, so
`keyEncoder`, `gcd`, `withVitalsOf`, `INERT` and `hitsKey` are all public API and any rename is a
breaking change. The package already ships ESM and CJS and is installable from GitHub, so this is
live. Split the genuine API from `@internal`.

**`BattleSpec` cannot round-trip.** It holds a live `Generation` object, which is not JSON. That
blocks an HTTP endpoint, a cache, and sharing a calculation by link — all named use cases. The
boundary wants `gen` as a number plus a caller-supplied dex.

**`Distribution<T>` is the stable currency, and should stay generic.** It is already the right
abstraction: `certain` / `branch` / `flatMap` / `map` is a monad, so KO chance, damage ranges,
survival curves and turn EV are all folds over it rather than new engines. `labels` — telemetry
riding *inside* a merged outcome instead of splitting it — is what lets crit rate be reported without
fragmenting the state space. Nothing about battles should leak into `src/probability`.

**A budget must be a branch count, never a time.** `RULES.md` records why: `dmg` sized a compute
budget from measured wall-clock and the same request answered differently between runs. Anything
that bounds work has to key off something known before the work starts, and belongs as a
`Distribution` combinator alongside pruning.
