# Scope

What v1 is, what it is not, and what a caller gets when they leave a field out. Decisions live here;
the ones that were open longest are collected at the bottom rather than left implicit in the prose.

## v1 is one two-sided turn

Both sides declare an action, the projector works out the order they resolve in, and the turn runs to
where `@pkmn/sim`'s turn ends — **through residuals**. Leftovers, status chip, weather damage and
timer ticks are inside the milestone, not after it.

This is deliberately the smallest thing `dmg` structurally could not do. One-sidedness baked in a
singular action, a fixed attacker/target direction, a speed calculation that ordered nothing, and no
home at all for effects pointing back at the attacker — recoil, drain, crash damage, contact
punishment. Every one of them becomes ordinary once the turn has two sides.

Residuals are net-new work, not a port: `dmg` declared `onResidual` and never called it.

### Done means one oracle-exact turn

A named scenario where **every** branch's probability matches a forced-branch `@pkmn/sim` run
exactly — not within a tolerance. One turn sits well inside the six-hit exactness horizon and nothing
underflows (`FINDINGS.md`), so exact equality is available here for free, and it is the tightest bar
this project will ever be in a position to assert. Take it while the scope is still small enough to
hold it.

That makes the oracle the critical path, and `dmg`'s oracle is one-sided. Forcing both sides'
branches, the speed order and the residual step is the first real work in this repo. Prove it bites
before trusting it — `dmg`'s had a bug that made every status-dependent comparison silently pass.

## Generations

Gen 9 only for now. Every finding, the random-branch census and every coverage number in these docs
was measured against gen 9.

But `@pkmn` reads mechanics out of a generation object and supports mods, and **this replicates that
flexibility rather than hardcoding a generation**. The requirement is testable and should be tested:
*a mod that changes a move's base power changes the answer with no code change.* Without a test in
that shape, "flexible" is an intention.

## Not in v1

| | |
| --- | --- |
| switching, hazards, on-entry abilities | a battle is two actives plus the teams behind them; nothing leaves the field yet |
| doubles | spread damage, redirection, position. Index by participant anyway — cheap now, expensive to retrofit |
| move-calling moves | Metronome, Sleep Talk, Assist, Copycat, Mirror Move, Me First, Nature Power. Refused by name, permanently: the move that resolves is drawn from a pool at runtime, so the input model stops applying |
| uncertainty over sets | see below — this is the one that gets misread |
| product queries over a projection | a debug renderer is in; KO chance, damage ranges and survival curves are the layer above and come later |

Chaining past one turn works — select a battle out of a projection and project it again — but only as
far as no line needs a replacement sent in. A faint ends the useful part of that line in v1.

## Defaults are completion, not uncertainty

A caller may write very little. `spec → battle` fills in the rest, and **that is the only place
defaulting happens** — no parser, convenience layer or second factory re-derives what a missing field
means.

What it does *not* mean: an unspecified item is **no item**, not a distribution over items. A sparse
spec resolves to exactly one battle, and the projection is exact for *that* battle — a different
claim from exact for the matchup the caller had in mind. An unknown set is a mixture the caller
assembles outside, by projecting each candidate and weighting the results. It is not a branch axis.

Two reasons to hold that line. A branch over sets multiplies a state space that already squares with
two sides. And it would put a prior — a judgement about what the opponent is probably running —
inside a library whose whole claim is that it never judges anything.

### The table

Entries marked † were the arbitrary ones — decided rather than justified, since a default that varies
between call sites is worse than one that is merely unfashionable. All four were settled 2026-09-09
and are not revisited.

| field | default | |
| --- | --- | --- |
| level | 100 | |
| nature | Serious | † Hardy is equally neutral; Serious was picked and is never revisited |
| EVs | 0 | † matches `@smogon/calc`, and the only fully-specified option — "competitive 252/252" needs a per-species spread rule no data source supplies |
| IVs | 31 | |
| ability | the species' first listed ability | Showdown's own default |
| item | none | |
| gender | the species' fixed gender, else male | † must be deterministic — Attract, Rivalry and Cute Charm read it |
| happiness | 255 | † Return and Frustration read it |
| moves | the action names one; a full moveset matters only once PP is tracked | |
| pp | full | |
| hp | full | |
| status | none | |
| boosts | all zero | |
| volatiles | none | |
| tera | the species' first type, not terastallised | |
| team | a side given only an active is a team of one | |
| field | no weather, terrain, screens, hazards or room | |
| turn | 1 | |

## Later, from `dmg`

`dmg` is frozen and archived outside this workspace. Nothing below is a live dependency, a starting
point, or something to consult while building v1 — it is a deliberate retrieval, later.

`src/mechanics/` — 12,045 lines across moves, abilities and items, most of it Pokémon Showdown source
sitting commented out beside each entry — is reference material to bring back and adapt into a test
page at a later date. It is not a v1 input and not a starting point. Coverage as measured: of the 121
gen 9 abilities with damage-relevant hooks, 39 implemented, 14 handled elsewhere, 68 silent; items
73 of 89.

## Settled

Nothing on this list is open any more. Decided 2026-09-09; the reasoning and the work that follows
from each are in `MILESTONE-1.md`.

- **The analysis layer.** Raw distribution plus a debug renderer, no product queries. A renderer earns
  its keep *during* correctness work in a way a product query does not, and `dmg`'s `result.ts` is the
  cautionary case for baking an answer shape in early.
- **What a battle inside a projection carries** where the input's action was — the action that
  produced it, as telemetry. It must not key the merge, and the merge key is a mapped type over
  fields classified keyed or telemetry so that this is a compile error rather than a discipline.
- **The † defaults above.**
