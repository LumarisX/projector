# Rules

The disciplines that made the difference in `dmg`. Each earned its place by something going wrong
without it.

## Correctness

**Enumerate branches; never sample them.** Do not seed-search or run batches of random battles to
observe a distribution. Sampling approximates the thing this project defines exactly. `@pkmn/sim`'s
methods are overridable and its PRNG is injectable — force each branch and compare exactly. Sixteen
runs, not ten thousand.

**No clock and no RNG may influence a result — only telemetry.** The same input must produce the same
output, byte for byte. This was violated twice in `dmg`: a move sampled its base power with
`random(10)` instead of enumerating four branches (and got the weights wrong doing it), and an
endpoint sized its compute budget from the measured wall-clock cost of the first resolve, so the same
request answered differently run to run. **A budget or a threshold must key off something known
before any work happens.** Timing belongs in a meta field and nowhere else.

**Refuse rather than guess.** A move, ability or item outside the supported class must raise, not
return a plausible number. `dmg` refused unsupported *moves* thoroughly and silently no-opped
unsupported *abilities and items*, which is how 68 abilities came to do nothing quietly.

**The sim is the oracle, and the dependency never inverts.** `@pkmn/sim` is a dev dependency. Never a
runtime import, or the correctness check becomes circular.

**Nothing is hardcoded that a mod should be able to change.** Read data from the generation, implement
mechanics in the handler tables. `dmg` accumulated eight participants as `if (ability.id === '...')`
inline in the damage path — Parental Bond, Protean, Libero, Infiltrator, Friend Guard, Dynamax, plus
the screens and spread rules — each one invisible to any table-driven check.

## Process

**Measure before optimising, and re-profile after every change.** The dominant cost moved four times
across eight optimisation steps. Optimising against a stale profile is wasted work.

**Do not relocate the cost.** Judge by total work removed, not by the line improved. See
`FINDINGS.md`.

**Prove the safety net catches things.** Perturb a constant, watch the test fail, revert. This applies
to characterization snapshots, to reachability assertions, and to the oracle itself — which had a bug
that made every status-dependent comparison silently pass.

**Verify claims before writing them down.** Several confident statements in this body of work were
wrong and had to be corrected: that short strings beat number keys (true only for 1–3 char keys),
that a reachability assertion would catch `heatproof` (it would not), that a berry fires at end of
move (it fires between hits), that "the failure mode is slowness, not a wrong answer" (it was a heap
exhaustion). Each was cheap to check and expensive to assume.

**Record rejected designs with the case that killed them.** Three separate mechanism proposals died
to a specific ability. Keeping the ability next to the rejection stops the idea being re-proposed.

## Code

**No explanatory code comments, `/** */` included.** Write code that reads without them. If an
invariant is load-bearing enough to want a comment, it belongs in `docs/` where it can be read,
argued with and corrected, rather than rotting next to code that changes. New files, tests and type
declarations are not exceptions. Where meaning is genuinely needed at the call site, put it in a
*name* — a test title, a well-named helper.

**Make illegal states fail to compile.** Where a classification must stay exhaustive — which fields
vary, which hooks exist — use a mapped type over the source keys so adding a field is a compile
error, not a silent omission. `dmg` proved this works: deleting one entry produced a `TS2741` naming
the missing property.

**Handlers are pure functions returning values.** No mutation of anything the caller owns. A handler
that changes state returns a delta and the layer that owns state applies it.

**One implementation of defaulting.** What a missing field means is decided in the factories that
build a battle, and nowhere else. Any convenience layer on top — parsing text, or other sugar —
translates into those constructors rather than re-deriving the defaults itself. `dmg` got this right
and it is the one part of its input layer worth keeping: the parser was a pure string→options
translator with no domain knowledge of its own.
