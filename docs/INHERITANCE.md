# What to carry over from `dmg`

Line counts measured 2026-09-08.

## Bring, more or less as-is

**`src/test/helpers/` — 1,188 lines. The oracle infrastructure.**

`verifier.ts` and `oracle.ts` script an `@pkmn/sim` battle with a fixed seed and forced branches so a
single branch can be compared exactly rather than sampled. This is what makes correctness a
measurable property. It works, it is load-bearing, and it caught six of the seven defects found in a
single day. Bring it and keep using it from the first commit.

**The probability model** — `distribution.ts` (420 lines) and the two-régime exactness handling. The
monadic `flatMap` with LCM common denominators is correct and was the thing `dmg` should have been
built on. Bring the ideas; the code is small enough to rewrite cleanly.

**The characterization harness pattern** — snapshot a corpus and prove every change against it. See
`FINDINGS.md` for the two properties it must have or it silently passes.

**`random.ts` — the state generator. Still not retrieved, and it is the largest thing outstanding from
this list (noted 2026-09-14).** `generate(gens, prng)` builds a random battle — generation, game type,
field, both sides, the move — and `verify()` runs it against the sim. Every differential scenario in
this repo is hand-written, so the corpus only covers what someone thought to name, which is precisely
the blind spot the `heatproof` class lives in. Retrieve the *shape*, not the code: this repo's
comparison is exhaustive and exact, so random scenarios should be enumerated rather than sampled a
thousand times, and generated only from what is currently supported. `CONSOLIDATION.md` carries it
as R1.

Everything not listed above is left behind. The engine, the data model and the text layer were all
shaped around a one-sided damage calculator; what was worth learning from them is in `FINDINGS.md`,
and the code itself is not a starting point.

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

## No live consumers

Checked 2026-09-08: neither `pokemon-draftzone-server` nor `pokemon-draftzone-client` depends on
`dmg` or imports anything from it — `speedchart.ts` now builds on `@pdz/sets` and `@pkmn/data`. There
is no call site to migrate and no API to stay compatible with.
