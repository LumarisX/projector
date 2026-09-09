# Architecture

The design to build, and the reasoning behind each piece. Derived from measured behaviour of `../dmg`
rather than invented — where a claim came from a measurement, the number is given.

## Four roles, four types

`dmg` had two names (`State`, `Context`) covering four jobs, and that is the root of most of its
trouble. Name all four.

| # | role | type | mutability |
| --- | --- | --- | --- |
| 1 | the partial spec a caller writes — fields may be absent | `Spec` | immutable; the only layer where a field may be missing |
| 2 | the complete battle — field, sides, teams, pokemon | `Battle` | immutable, serializable; the public API type, in and out |
| 3 | the invariants of one advance, plus derived values | `Frame` | immutable parts shared; one mutable scratchpad, reused |
| 4 | what branches | `Bucket` | a packed number; neither allocated nor mutated |

Two cross the API boundary. Two never leave the engine.

## Split every participant by who owns the field

This is the load-bearing idea. In `dmg`, advancing one branch did this:

```ts
const pokemon = {...defender, hp, boosts, item, hurtThisTurn};
```

**25 fields copied to change 4**, once per branch — about 430,000 times in a single ten-hit resolve,
each also allocating a fresh state and sides array. The waste is that one object mixes what the
caller fixed with what the battle changes.

| | fields | lifetime |
| --- | --- | --- |
| **Build** — specified by the caller, or follows from it | species, level, weight, gender, happiness, nature, evs, ivs, stats, maxhp, types, addedType, teraType, terastallized, ability, position | fixed for the whole advance; **shared by reference, never copied** |
| **Vitals** — what a move can change | hp, boosts, item, status, statusState, volatiles, hurtThisTurn, pp | varies per branch |

`ability` sits in Build because nothing changes it yet; Trace and Skill Swap would move it across.

**Vitals then splits again.** `hp` is a dense integer; everything else is *categorical* and takes
very few distinct values in one advance — usually one, up to about eight against Stamina or a
consumable item. So the categorical part interns to a small id and a branch is a number:

```ts
type Bucket = number;
// ((((vitalsId * hitSpan + remaining) * hitSpan + crits) * 4 + flags) * hpSpan) + hp
```

Nothing is allocated per branch. Advancing reads `hp` and `vitalsId` out of an integer, computes the
new ones, and writes an integer back.

### Index buckets by participant from day one

Only the target's vitals can change during a single one-sided move, which is what let `dmg` key
cheaply. **Two-sided turns break that**: both sides' HP, boosts, item and status vary, so the bucket
must hold N participants' vitals ids and the state space roughly squares.

Designing the bucket around "the target varies" is cheap now and expensive to retrofit. Index by
participant even while only one of them can move.

## The split is decided by pinning, not by which field it is

The table above is the *default*, for a caller who specified nothing beyond the participants. The
real rule:

> **Anything the caller pinned is fixed for this advance. Everything they left open is what
> branches.**

A pin collapses an axis. `dmg` already did this in three unrelated places without a shared name —
`move.crit` collapsed the crit axis, `move.hits` collapsed the hit-count axis, and `magnitude` was
*required*, collapsing an axis that was never built. Name it once and every axis becomes pinnable by
the same mechanism, which turns real questions into ordinary inputs:

- "what if it crits and rolls max?" → pin crit and the damage roll
- "assume it hits" → pin accuracy
- "it's already at +2" → pin boosts, which stays branchable afterwards because Stamina can still move
  it

Two kinds of pin, and they behave differently: **crit, hits and move-data branches are consumed by an
axis and collapse it**; **hp, boosts and status are Vitals with a specified starting point**. Both are
pins; they differ in whether an axis reads them.

## Instructions are not state

`dmg` kept the move inside the state (`State.action.move`, included in the merge key). That is wrong
and it cost real bugs — a move-data branch flag leaked into resulting states and had to be scrubbed
before accumulating, and outcomes that differed only by the move used failed to merge.

The battle is who is on the field, at what HP, with what boosts. **What each side does is an
instruction.** Consequences, all good:

- outcomes differing only in the move used merge correctly
- nothing move-shaped can leak into an output state
- `resolveMove` and `resolveTurns` become one function with an instruction of one turn or N

## The transition is the only primitive

Everything stochastic is one shape: `Bucket → weighted Buckets`.

| axis | branches |
| --- | --- |
| move data | e.g. Fickle Beam 70/30 |
| accuracy | hits / misses |
| hit count | iterate with termination, never a product |
| damage roll + crit | one transition, 16 rolls × crit weights — *this is the damage kernel* |
| secondary | triggers / does not; some sample a status three ways |
| speed order | ties are a branch |

`dmg` hand-rolled five of these as separate interfaces plus a bare `number[]`, each with its own
denominator arithmetic, while a correct monadic `flatMap` sat unused forty lines away. Build the
composition primitive first and express every axis through it.

Two structural facts that took a rewrite to learn:

- **Crit and the damage rolls are one transition, not two.** Crit is an input to damage, not a
  property of the resulting state.
- **Termination needs its own representation.** A line of play can end mid-move — the move missed, or
  the target fainted — and must not receive further hits. It is not derivable from the state: a
  missed move leaves the state untouched. Carry `done`, and `landed` separately, because a move that
  connected and fainted the target still applies its secondaries while a move that missed applies
  none.

## Handlers

One scope for every handler: the `Frame`. `dmg` had four tables with three different scope shapes,
one of which was already a union, and the narrow one (`Context.Pokemon`) was an arbitrary subset that
excluded the field and the opposing Pokémon — a ceiling that at least 15 of 62 unimplemented
abilities hit.

Two things must be true that were not:

1. **A handler's return channel carries effects, not just modifiers.** Charti/Shuca/Occa need Context
   data *and* consume the item; Focus Sash both changes damage and consumes; Air Balloon is a pure
   effect. So the effect channel is **orthogonal to scope** — widen the return type
   (`number | {mod?, effect?}`), do not split the scope.
2. **No handler mutates.** State-changing handlers return a delta and the layer that owns state
   applies it. `dmg`'s berry handlers wrote to a throwaway context object, so they were wrong even
   when reached.

And every hook must declare which participants are consulted for it, as data, so "is this handler
ever asked?" is assertable. `dmg` had four hooks declared and never called, plus one implemented
handler that had never once executed.

## Two-sided turns

Not required immediately, but the groundwork must not preclude it. A turn is a composition of
transitions: speed order (branching on ties) → first mover's move → second mover's move, skipped if
fainted → end-of-turn residuals.

What `dmg` would have needed to change, listed because it shows what to get right from the start:

- the action is singular and baked into the state
- `resolveMove` reads attacker and target from that action, so direction is fixed everywhere
- speed is computed but never used to order anything, and ties are a branch nobody enumerates
- residuals are not modelled; `onResidual` is a declared, never-called hook
- **the entire "unsupported" list is attacker-affecting effects** — self effect, recoil, drain, crash
  damage, contact punishment. They were refused precisely because a one-sided calculator had nowhere
  to put damage reflected back onto the attacker. Two-sided means all of them must work.

## Probability arithmetic

Keep integer counts on a common denominator, and merge by resulting state. Two régimes, because past
about six hits the counts leave the exactly-representable range:

- while both totals are safe integers, assert **exact** equality
- beyond that, assert a tight relative tolerance and report which régime a result is in

The arithmetic itself never needs changing — JS numbers are float64 already and summing positive
counts has no cancellation, so past 2^53 sums stay correct to ~1e-16 relative. Only the assertion
does. `dmg` spent real time on a phantom "merge bug" that was the exactness horizon wearing the wrong
error message.

Nothing underflows: the smallest probability in a ten-hit enumeration is ~1e-36 against float64's
~1e-308 floor, so no branch needs discarding for representability. Pruning stays a deliberate choice,
never a necessity.
