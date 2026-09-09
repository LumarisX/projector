# What to carry over from `dmg`

Line counts measured 2026-09-08.

## Bring, more or less as-is

**`src/mechanics/` — 12,045 lines. The irreplaceable asset.**

| file | lines |
| --- | --- |
| `moves.ts` | 5,930 |
| `abilities.ts` | 3,245 |
| `items.ts` | 2,324 |
| `index.ts` | 483 |
| `conditions.ts` | 63 |

Most of it is commented-out Pokémon Showdown source sitting next to each entry, which is the porting
roadmap for everything not yet implemented. Re-deriving this is weeks of work with no upside. Bring
it wholesale and adapt the handler signatures.

Be aware what the coverage actually is, because "in the table" is not the same as implemented — most
entries are present but entirely commented out. Of the 121 gen 9 abilities with damage-relevant hooks
in the sim: **39 implemented, 14 handled elsewhere in the engine, 68 silent**. Items are far better:
73 of 89.

**`src/test/helpers/` — 1,188 lines. The oracle infrastructure.**

`verifier.ts` and `oracle.ts` script a `pdz-sim` battle with a fixed seed and forced branches so a
single branch can be compared exactly rather than sampled. This is what makes correctness a
measurable property. It works, it is load-bearing, and it caught six of the seven defects found in a
single day. Bring it and keep using it from the first commit.

**The probability model** — `distribution.ts` (420 lines) and the two-régime exactness handling. The
monadic `flatMap` with LCM common denominators is correct and was the thing `dmg` should have been
built on. Bring the ideas; the code is small enough to rewrite cleanly against the new types.

**The characterization harness pattern** — snapshot a corpus and prove every change against it. See
`FINDINGS.md` for the two properties it must have or it silently passes.

## Leave behind

**`state.ts` (916) + `context.ts` (690)** — the two-name, four-role data model. This is the thing that
is wrong; see `ARCHITECTURE.md`.

**`result.ts` (776)** — the tier-1 legacy path. It answers "how much damage" in `@smogon/calc`'s
shape: a range plus a text description, with a `NumberDistribution` over damage numbers. That is the
thing this project explicitly is not. Its useful parts become analysis functions over a
`Distribution<Battle>`: range is a projection, `toString()` is a formatter, provenance rides on the
advance rather than the result. It is already half dead — `Result.toString()` has thrown for every
state since a refactor months ago, hidden behind an already-red test.

**`parse.ts` (991) + `encode.ts` (437)** — text in and out, `252 SpA Lucario Aura Sphere vs. ...`.
Decide deliberately whether a text API is wanted at all. If it is, it should be sugar over the `Spec`
constructors, never a second implementation of defaulting. `dmg` got this right: `parse.ts` is a pure
string→options translator and every domain default lives in the factories. Keep that discipline if
you keep the feature.

**`resolve.ts` (537) and `turns.ts` (272)** — the engine. Worth reading closely for the *findings*
(the branch axes, the HP-marginal projection, the termination handling) but the code is shaped around
the old data model. Rewrite against buckets.

## Bring the ideas, not the code

**The HP-marginal fast path.** When the only thing varying across a turn's outcomes is the target's
HP, every turn shares the same damage distribution, so one resolve plus an HP-marginal iteration
gives the identical answer. This took a ten-turn ten-hit move from *unanswerable* to 606 ms.

But the gate is the whole risk, and it is the one place that design rots: it required checking that
every outcome keys identically to the input once HP is restored, **and** that the target's ability
and item and the move sit outside a hand-maintained list of things that read target HP. A new handler
reading HP without being added to that list silently returns a wrong answer. If you build this,
derive HP-dependence from the handlers themselves rather than a central list.

**Merging on resulting state, never on path.** The single most important property. Two paths that
reach the same state must become one outcome.

**Labels as telemetry.** Outcomes can carry per-axis breakdowns — how many crits, which move-data
branch — as a marginal that rides along inside a merged outcome. Crucially the label must **never**
key a state: two paths differing only in crit count still merge, and the counts add inside the merged
outcome. Get this backwards and merging stops working.

## The one live consumer

`pokemon-draftzone-server`'s `speedchart.ts` imports `State` and `computeStats` from `dmg`. Nothing
else consumes it. Breaking changes are fine; that one call site moves when you are ready.
