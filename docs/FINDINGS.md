# Findings

Expensive knowledge from `../dmg`. Everything here was measured or reproduced, not reasoned about.

## The bug class that dominates: handlers that never fire

A handler that is written, registered, and never invoked returns a plausible number. No test can tell
"this ability does nothing here" from "this ability was never asked". Seven instances were found in a
single day:

| | |
| --- | --- |
| `heatproof` | fully implemented, never invoked — the base-power chain consulted the *attacker's* ability and item only |
| ability stat modifiers | no stage existed at all; damage read `attacker.stats[stat]` raw, so Dragon's Maw, Transistor, Fur Coat and the Ruin quartet were silent |
| target immunity | the immunity hook was consulted on the move and the weather, never the target |
| `onEat` | implemented for two berries, reachable only from a hook the live path never calls |
| four declared hooks | `onAnyBasePower`, `onModifyWeight`, `onResidual`, `onModifyMoveStat` — declared, never called |
| burn | applied as a blanket damage modifier with no category check, **halving special damage too** |
| the oracle itself | `setStatus(pokemon.status)` instead of `setStatus(p.status)`, so every status-dependent differential test ran against a healthy Pokémon |

Two defences, and they catch different things:

- **Reachability assertion** — declare which participants are consulted for each hook, then assert no
  handler is defined for a hook nothing consults. Catches the orphans. **It does not catch
  `heatproof`**: that declared a hook which *is* consulted, just from the wrong side, and nothing in
  the tables says an ability is defender-side. Polarity is not checkable from data.
- **Differential sweep against the sim** — catches everything else, including polarity and wrong
  constants. This is the load-bearing one.

## Silently wrong, and still unfixed in `dmg`

Damage-relevant and returning plausible numbers with no complaint:

| | reported | actual |
| --- | --- | --- |
| Electro Ball | 8 | 494 |
| Revelation Dance | 184 | 504 |
| Freeze-Dry | 72 | 288 |
| Ruination | 100 | 252 |
| Endeavor | 3 | 163 |
| Hard Press | 1 | 52 |
| Psywave | 1–4 | 50–150 |
| Tri Attack, Dire Claw | damage right, **status silently dropped** | |
| Sharpness, Dragon's Maw, Rocky Payload, Transistor, Sword of Ruin | 1.3–1.5× low | |
| Purifying Salt | ~2× high | |
| Well-Baked Body, Earth Eater, Wind Rider | full damage | **zero** |

The last group is the worst class: substantial damage reported against a hard immunity.

## Random branches: the full gen 9 census

Every move whose handler code calls `randomChance` / `random` / `sample` — 28 moves, of which four
matter:

| move | shape |
| --- | --- |
| Fickle Beam | 30% double base power |
| Present | 20% heal / 40% 40 BP / 30% 80 BP / 10% 120 BP |
| Magnitude | `random(100)` → 7 base powers, weights 5/10/20/30/20/10/5 |
| Shell Side Arm | 50/50 category, **only on an exact damage tie** |

Magnitude and Shell Side Arm need *conditional* branch lists — Magnitude branches only if the caller
did not pin it, Shell Side Arm only on a tie — so branch declarations must be a function of the
participants, not a static array.

The rest are status moves, random durations, or **move-calling moves — Metronome, Sleep Talk, Assist,
Copycat, Mirror Move, Me First, Nature Power — which are an explicit non-goal.** The move that
resolves is drawn from a pool at runtime, so the input model stops applying and a faithful answer is
a mixture over ~900 sub-distributions that answers nobody's question. Refuse them by name.

## Mechanics facts worth not re-deriving

- **Berries fire between hits, not after the move.** Measured decisively: a ten-hit move that KOs a
  499/714 target without a berry leaves it at **127 HP with Sitrus**. End-of-move healing cannot
  resurrect a fainted Pokémon. Note that the obvious experiments *cannot* distinguish the two models
  — with no faint and no HP cap, `start − damage + heal` is identical either way. Only a case where
  the berry prevents a faint separates them.
- **Ordering within a multi-hit move is not exchangeable.** Stamina raises Def per hit, Focus Sash
  and Sturdy only trigger at full HP, and a Sitrus threshold crossed in a different order gives a
  different result. `(hits, crits)` is a sound output *label*, but never a licence to enumerate
  combinations instead of permutations. Iterate hit by hit.
- **The 16 damage rolls are not always 16.** Psywave's damage callback returns 101 equally likely
  values. Do not bake the roll count into a kernel, a memo key, or a bucket layout.

## Performance: what actually costs, in order

Measured across eight optimisation steps on `dmg`, which took a five-hit move from 129 ms to 14 ms
and a ten-hit move from 127 ms to 55 ms.

1. **Allocation, by a mile.** Copying 25-field participant objects per branch; ~430,000 per ten-hit
   resolve. This is what the Build/Vitals split exists to kill.
2. **Redundant work hoisted out of loops.** Rebuilding the per-hit move object once per *bucket*
   rather than once per *hit* was 16.6% of runtime on its own.
3. **Keys, but only when long.** Full state keys were 40% of runtime at their worst and 5% after
   narrowing them to the fields that actually vary.

Two measurement traps:

- **Micro-benchmarks with short keys lie.** 1–3 character keys are cached by V8, making strings look
  faster than numbers. With realistic ~35-character keys over 5,000 distinct values: strings 14.5 ms,
  **numbers 4.7 ms**, and building the string was 10.2 ms of the 14.5.
- **Profile after every change.** The dominant entry moved four times across eight steps —
  `flatMap`, then `forHit`, then the merge, then allocation. Optimising the previous profile's
  hotspot wastes the work.

**And the rule that governs all of it: do not relocate the cost.** Judge a change by total work
removed, not by the line it improves. Packed keys move cost from string building into hashing.
Hash-consing moves hashing to construction. Returning branches unmerged halves keying and doubles
allocation. The only structural win is not creating the object at all.

## Rejected designs, and what killed each

- **Branch logic keyed on a label string** (`move.branch === 'allOut'`) — makes a *reporting name*
  load-bearing; rename the label and a damage calculation changes. The branch must set real data;
  the label is telemetry only.
- **A declared stage table** replacing the hook vocabulary — restructured the half that worked. Of 24
  hooks, 20 return `number | undefined`; that layer was already a uniform functional
  `(scope) => modifier`. Every defect was a *call-site* problem, not a naming one.
- **Stages plus an explicit role sub-key** — Water Bubble boosts its holder's Water moves *and*
  weakens incoming Fire, so the same entry is walked in both roles. The design reduced to reinventing
  the `onSource` prefix one level down.
- **An `onAbsorb` hook** — it had no trigger of its own, which is the same implicit coupling that
  killed `heatproof`. The immunity decision *is* the trigger, so the consequence belongs in its
  return value.
- **Splitting handler scope by kind** (state-triggers take a plain participant, modifiers take the
  full context) — the resist berries need context data *and* consume the item, so one handler is both
  kinds. The effect channel is orthogonal to scope.
- **Interning a variant by object identity** — correct but catastrophic: the boosts object identity
  is preserved *unless* Stamina fires, and when it does every branch gets a fresh id, nothing merges,
  and the process runs out of heap. "The failure mode is slowness, not a wrong answer" was too
  generous. Intern by value, memoised per object.

## The characterization harness needs two properties

Or it silently passes while answers change:

- **Compare probabilities, not counts.** GCD normalisation legitimately moves a denominator — one
  refactor took a total from 6.97e35 to 8.6e33 while changing no answer.
- **Sort keys, and round.** Label insertion order produced three phantom failures on the first run;
  past the exactness horizon the last ulp moves with accumulation order. Rounding to 12 significant
  figures is far tighter than any mechanic-level change and far looser than float noise.

And **prove the harness bites** before trusting it: perturb a constant, confirm it fails, revert. A
baseline nobody has shown can detect a change is worth nothing.
