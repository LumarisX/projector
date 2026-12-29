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

### Champions rules (added 2026-10-27)

A mod that changes *data* changes the answer for free. A mod that changes a *handler* cannot, because
`@pkmn/data` strips handlers, so those changes are hand-modelled once per ruleset. Champions is the first:
a generation whose dex mod id starts with `champions` (the server registers `champions`, `championsrega`,
`championsregb` and `championsnatdex`) plays Champions rules. Since 2026-11-28 those rules are the
`champions` layer's knobs in `src/mechanics/layers.ts` (see `RULESETS.md`), not branches:

- stats are `base + points + 20` (HP `base + points + 75`), the spec's `evs` being stat points, with the
  nature applied after; level does not enter the stat. That is the standard formula at level 50 with the
  points converted by `@pdz/sets`' stat-point system, which is how it's computed now;
- level defaults to 50, the level the game plays at;
- full paralysis is 1 in 8;
- sleep lasts 2 or 3 turns, drawn from `[2, 3, 3]`;
- freeze starts at 3 turns, counts down on every attempt to move, thaws 1 time in 4, and always thaws
  when it reaches zero;
- max PP is `(pp / 5 + 1) × 4`, with `pp` first capped at 20;
- Unseen Fist reaches through protection for a quarter, as Piercing Drill does;
- nothing can terastallize.

`src/test/champions.test.ts` runs every rule against the sim with `@pkmn/mods/champions` registered.
`moddedGeneration(Dex, 'champions', Champions)` builds such a generation from any dex with a `mod`
method, so a caller needs no `@pkmn` type casts; the test helper builds its own through it.

### Mega evolution (added 2026-10-27)

A Pokémon can start as its mega forme (name the forme as the species), or evolve during the turn
(`{move, mega: true}` on its action, holding the stone for its species). Evolving happens before the turn
is ordered, in speed order, so the new speed decides who moves first, as the sim does from gen 8 on. The
old ability's end and the new one's start are consulted. A mega whose ability brings weather (Drought,
Drizzle, Sand Stream, Snow Warning) sets it as the sim does: no change if that weather is already up,
otherwise it replaces the weather standing, and the slower of two evolving megas sets the weather that
stays. Two megas tied on speed that bring different weather refuse, since the sim breaks that tie at
random. A mega whose ability acts on entry in any other way (Intimidate) refuses.
The forme's build is worked out at resolve time; `megaEvolved` on the vitals switches every read of
species, stats and ability to it. A mega stone is inert to every hook: it does nothing in battle but
refuse to be taken.

## Not in v1

| | |
| --- | --- |
| switching, hazards, on-entry abilities | a battle is two actives plus the teams behind them; nothing leaves the field yet. Planned as milestone 2 (`MILESTONE-2.md`, 2026-11-28): replacements are declared on the action that causes them, and a knockout's replacement starts the next turn |
| the rest of doubles | Commander, and anything that needs a replacement sent in; both wait on switching. `gameType: 'doubles'` (added 2026-10-27) fields one or two Pokémon a side. A side with one stands for a doubles side whose partner is outside the projection: spread moves count that partner, screens take 2732/4096, a knockout does not end the battle, and anything whose answer depends on the unseen Pokémon refuses (a foe picked at random, hits split between foes, a Protect that moves last). A side with two (added 2026-10-29) is all seen: single-target moves name their target and turn to the other foe as the sim does, and a bystander's ability or item must be supported and must not reach past its holder. A damaging spread move into two or three seen Pokémon (added 2026-10-29) tries, rolls and hits each in the sim's order, and a side with both Pokémon seen and none left ends the battle. Follow Me, Rage Powder, Lightning Rod and Storm Drain draw single-target moves, and Helping Hand boosts a partner still to act (added 2026-10-29). Wide Guard and Quick Guard guard a side, and Victory Star, Friend Guard and Pastel Veil answer for a partner (added 2026-10-29). Status moves into several Pokémon, Battery, Power Spot, Steely Spirit, Sweet Veil and Aroma Veil (added 2026-10-29). Ally Switch, Symbiosis and Flower Veil (added 2026-10-29); Flower Gift is inert, since no Cherrim exists here |
| move-calling moves | Metronome, Sleep Talk, Assist, Copycat, Mirror Move, Me First, Nature Power. Refused by name, permanently: the move that resolves is drawn from a pool at runtime, so the input model stops applying |
| uncertainty over sets | see below — this is the one that gets misread |
| product queries over a projection | a debug renderer is in, and `probabilityWhere` with `over`/`fallen` over a line (2026-10-29). `strikeDamage` and `knockout` (2026-12-28) answer damage and KO chance for one move on its own, under the convention in the README. Survival curves and a named answer over a whole turn come later |
| Struggle | a Pokémon whose chosen move has no PP left is refused when the turn starts; the sim would have it Struggle |

Chaining past one turn works — `nextTurn(state, {p1, p2})` names the next turn's moves on a projected
state, and `projectLine(battle, plan, turns)` runs a whole line (both added 2026-10-29) — but only as far
as no line needs a replacement sent in. A faint ends the useful part of that line in v1: `nextTurn`
refuses a state waiting on one, and `projectLine` carries such an outcome forward as ended. What a turn
leaves behind carries into the next: PP spent, a mega evolution (a second one from the same side is
refused), a choice item's lock rules out every other move, an eaten berry is gone with `lastItem` set,
and a screen set with Light Clay counts down from eight. `nextTurn` translates move names through the
same `sideActions` that `resolve` uses, so the two cannot disagree on what a name means.

Before `nextTurn`, a caller naming the next turn's moves had to respec the battle through `resolve`,
which refilled PP; a Klefki stalling Mega Staraptor ran forever on Close Combat until its 8 PP were capped
by hand. `src/spec/next.test.ts` checks a chained turn against a respec into the same state and that
respec against the sim.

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
| game type | singles | |
| level | 100 | 50 under Champions rules |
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
  cautionary case for baking an answer shape in early. Loosened 2026-10-29 at the owner's ask, after
  hand-driving a multi-turn Champions line: `projectLine` returns raw per-turn distributions, and the
  only queries are `probabilityWhere` and the `over`/`fallen` predicates. No answer shape is baked in.
  Loosened again 2026-12-28 at the owner's ask, so this can replace `@smogon/calc` in the teambuilder: `src/strike`
  answers one move's damage and KO chance. It sits beside the projection and layers its own tables over the mechanics,
  so nothing it accepts loosens what a turn refuses.
- **What a battle inside a projection carries** where the input's action was — the action that
  produced it, as telemetry. It must not key the merge, and the merge key is a mapped type over
  fields classified keyed or telemetry so that this is a compile error rather than a discipline.
- **The † defaults above.**
