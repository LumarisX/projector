# Milestone 2 — switching

**Planned 2026-11-28.** S1 and S2 are built (2026-11-28) and S3 (2026-12-17), below; S4 is built bar its end-of-turn triggers (2026-12-17); S5 is not.

Pokémon leave the field and come in, so lines run through a knockout. This sequences the work and states what each
phase must prove. It does not prescribe an internal design. That is still deliberately unwritten, and nothing here
should become an architecture doc.

Done means the same bar as milestone 1. Every phase lands with differential scenarios where every branch matches a
forced-branch `@pkmn/sim` run exactly, and with the deliberate breaks that show those scenarios catch something.

## Decisions closed 2026-11-28

| | |
| --- | --- |
| who comes in after a mid-turn switch | **declared up front**, on the action that causes it (for example U-turn naming the Pokémon that replaces its user). With one able Pokémon on the bench, the name may be left out. Only chance branches, as `SCOPE.md` already says of actions; a player's choice is never a branch axis |
| where a projected turn ends | **after the residuals, as now.** Replacements for a knockout start the next turn: `nextTurn` and `projectLine` take them and run their entry effects before ordering that turn |
| order | **foundation first**: leaving and entering, then switch actions, forced switches, self-switching moves, faint replacements |

A forced switch that the sim resolves at random (Roar, Whirlwind, Dragon Tail, Circle Throw, Red Card) is chance, so
it branches evenly over the Pokémon able to come in.

## What waits on this today

These are the entries and moves this milestone should turn from refused or inert into answered. Each phase lists the
ones it owns.

- **Abilities:** Regenerator, Natural Cure, Zero to Hero, Imposter, Emergency Exit, Wimp Out, Arena Trap, Shadow
  Tag, Magnet Pull, Suction Cups, Commander activation, Zen Mode's end, Mountaineer and Rebound (fresh switch-ins),
  Stakeout (a target that just came in).
- **Items:** Heavy-Duty Boots, Shed Shell, Eject Button, Eject Pack, Red Card.
- **Conditions:** Stealth Rock, Spikes, Toxic Spikes, Sticky Web (they matter on entry), the partial-trapping
  volatiles, Ingrain.
- **Moves:** U-turn, Volt Switch, Flip Turn, Parting Shot, Teleport, Chilly Reception, Baton Pass, Shed Tail, Roar,
  Whirlwind, Dragon Tail, Circle Throw, Pursuit.
- **Lines:** `nextTurn` refuses a state awaiting a replacement, and `projectLine` treats it as ended.

## Phase S1 — leaving, entering, and the oracle

The oracle comes first again, because it decides what a switch even produces.

- **The oracle sends switches.** A scenario can declare `switch N`, and a turn can start with a replacement
  pending. The adapter reads the bench back after the turn, with the same read-back checks as the actives. *Prove it
  bites:* a switch scenario with one deliberately wrong expectation must fail.
- **A Pokémon leaving** goes through `leftField` (`src/state/leaving.ts`), whose `ON_LEAVING` map decides every
  vitals field, read from the sim's `clearVolatile` and `switchIn`, and keeps only the ability state an entry names in
  `outlasting` (Battle Bond's `bondTriggered`). The map is checked by unit tests only so far, so the first S1 scenario
  compares it field by field against the sim. Then its ability's end runs: Regenerator, Natural Cure, Zero to Hero,
  Neutralizing Gas ending, and a primal weather losing its holder.
- **The `start` hook widens.** It consults the ability alone today. Entry needs the item (Booster Energy, Room
  Service, the seeds), the side's conditions (hazards) and the field. Widen `CONSULTED.start` and register any new
  field in `FIELDS`; the typed consult then refuses to compile a field read under a hook that does not name it.
- **What turns on.** `npm run todo` lists every entry marked `awaiting('S1')`. Each one comes off that list in this
  phase, with a scenario, and the same holds for `S2` and `S3` later.
- **A Pokémon entering** takes the entry hazards in the sim's order. Heavy-Duty Boots and Levitate or Flying spare
  it where the sim spares it. Then its entry ability runs through what already handles mid-turn starts, and Imposter
  and Commander stop refusing.
- **Must prove:** each of those against the sim, including two hazards on one switch-in, a switch-in fainting to
  Stealth Rock, and an entry ability answering a hazard's damage.

### S1 as built (2026-11-28)

Leaving cannot be compared against the sim without something that leaves, so a plain singles switch action moved
into S1 from S2. 41 scenarios in `src/test/switching.test.ts` match the sim, and each mechanic was broken on purpose
to show a scenario catches it.

- **The action.** A side declares `{switch: N}` (team index). It ranks at the sim's switch order (103), ahead of
  every move, faster first, a speed tie branching evenly. The oracle sends `switch N+1`, can now set a benched
  Pokémon's hp and status, and compares the bench regardless of the sim swapping team positions.
- **Leaving** (`src/turn/switch.ts`): an Update, then the `leave` hook (Regenerator, Natural Cure, Zero to Hero),
  then the ability's end (Neutralizing Gas waking the foe, a primal weather or Air Lock lifting), then `leftField`.
  Reading the sim moved four fields from reset to kept: the status (Toxic counts again only on the way in),
  active turns, ability state, and the Cud Chew and Disguise state, which the sim re-initialises on entry.
- **Entering:** `cameIn` re-initialises those, then the `enter` hook and the start handlers run in the sim's
  `SwitchIn` order (priority, then the effect-type sub-order): the four hazards with Heavy-Duty Boots, grounding,
  Magic Guard, Safeguard and the Poison-type absorb, Toxic's counter, the entry ability through `started`, a choice
  item's start, and an Update (a Sitrus Berry after Stealth Rock). A switch-in that faints to a hazard never starts
  its ability.
- **Hooks:** `leave` and `enter` are new, `start` and `end` now reach items, and an ability's explicit `onSwitchIn`
  counts as its start in the census, as the sim's own callback lookup does.
- **Still refused:** Imposter (Transform is not modelled), a switch in doubles, a switch beside a foe that traps
  (until S2), Neutralizing Gas coming in beside a primal weather or Slow Start, and Pursuit (already refused by name).
  Commander's activation needs doubles switching, so it moves to S2.

## Phase S2 — a switch as an action

- The singles switch action landed in S1. What is left of it here: switching in doubles (positions, partners,
  Commander activating as Tatsugiri comes in beside Dondozo), and lifting the coarse refusal beside a trapping foe.
- **Whether a switch is allowed is checked when the turn starts**, the way an unusable move is refused now.
  Trapping decides it: Arena Trap, Shadow Tag, Magnet Pull, the partial-trapping volatiles, Ingrain, and the
  exceptions (Shed Shell, a Ghost type, a foe that shares Shadow Tag).
- Pursuit either answers here (it acts first on a switching target and doubles its power) or keeps refusing by name.
  Decide when this phase starts, from how much the queue model needs to change.
- **Must prove:** a doubles switch, a switch blocked by each trap and each exception. A switch into a hit, both
  sides switching, Stakeout and Speed Boost against a fresh switch-in are already proved in S1.

### S2 as built (2026-11-28)

- **Trapping** is a `trap` hook checked as the turn starts: a trapped Pokémon could not have chosen to switch, which
  is what the sim does too (it rejects the choice), so it refuses rather than projecting a failed switch. Arena Trap
  (grounded foes), Shadow Tag (foes without it), Magnet Pull (Steel types), Ghost types immune from gen 6, Shed Shell
  freeing its holder, and Commander's volatiles pinning both Pokémon past Shed Shell and Ghost. The oracle now works
  out trapping after it applies a scenario's state, as the sim does before each turn's choices.
- **Pursuit** cuts in before a foe switches out, at double power and never missing, through a `recalling` mark on
  the battle; a switcher it knocks out never switches. Mega evolution now waits for every switch on a turn with one
  (the sim's order 104 after 103), so an Intimidate switch-in reaches a Metagross while Clear Body still holds.
- **Doubles** switch positions and partners, two switches on one side in speed order, and Commander activating
  either way: Tatsugiri coming in beside Dondozo, or Dondozo beside a Tatsugiri that then loses its queued action.
- **Found on the way:** the move census scanned gen 9 moves only, so 17 past-generation moves with handlers (Hidden
  Power, Sky Drop, Geomancy, Synchronoise and others) were answered as plain moves in National Dex play. It now scans
  the past-generation dex; those refuse by name, and four calling moves joined `CALLING`.
- **Still refused:** two Pursuit users on one switcher, a mega evolution on a turn Pursuit cuts in, and a mega
  evolution after a switch before gen 8.

## Phase S3 — forced out

- Roar, Whirlwind, Dragon Tail, Circle Throw and Red Card branch evenly over the Pokémon able to come in.
- Suction Cups, Ingrain, a commanding or commanded Pokémon, and an empty bench stop it, as in the sim.
- **Must prove:** an even branch over a two-Pokémon bench, each blocker, and Dragon Tail's damage landing before the
  drag.

### S3 as built (2026-12-17)

38 scenarios in `src/test/forced.test.ts` match the sim (singles and doubles), and the even branch, the anchors, the
cancelled action, the drag surviving its user's faint, Life Orb's skip, a spent Red Card and Mountaineer were each
broken on purpose to show a scenario catches it.

- **The mark.** A forced switch sets `dragging` on the battle (a team slot, like Pursuit's `recalling`), as the sim
  sets `forceSwitchFlag`. Dragon Tail and Circle Throw set it after secondaries and before the damaging-hit
  reactions, so Rough Skin still answers and a user it knocks out still drags. Roar and Whirlwind are `PERFORMED`:
  they fail with nobody able to come in, and otherwise land through Protect and Substitute as the sim has them.
- **The drag.** After the action, before faints, each marked Pokémon still standing is replaced at random, evenly
  over the bench, through `switched(…, dragged)`: no Update before leaving (the sim skips `BeforeSwitchOut`), then
  the same leave and entry as a switch, hazards and entry abilities included. A dragged Pokémon's queued action is
  gone; the queue drops any mover no longer on the field.
- **Blockers** are a `drag` hook with one field, `anchors`: Suction Cups and Guard Dog hold (`null` in the sim, so
  the move still succeeds; Mold Breaker gets through), the Commander volatiles fail the move. Soundproof stops Roar
  through the existing move blocks.
- **Red Card** (`ejectsAttacker`) acts after the holder's abilities (Pickpocket, Color Change, Berserk), spends
  itself even when the attacker is held, and marks the attacker; Life Orb and Shell Bell then skip it, Sheer Force
  stops the card, and a target Dragon Tail already marked keeps it. Pickpocket steals nothing on a drag.
- **Found on the way:** Mountaineer's Stealth Rock immunity on entry was unmodelled, behind a census gate that
  assumed only switching moves bring a Pokémon in; it now declares `blocksResidual` for Stealth Rock. Zen Mode
  declares the volatile its end clears.
- **Still refused:** a forced switch or a Red Card among several targets of a spread move. Ingrain is not modelled
  at all, so it refuses as a volatile.

## Phase S4 — switching yourself out mid-turn

- U-turn, Volt Switch, Flip Turn, Parting Shot, Teleport and Chilly Reception send in the declared replacement after
  their effects.
- Baton Pass carries boosts and the volatiles the sim carries. Shed Tail passes a Substitute.
- Eject Button, Eject Pack, Emergency Exit and Wimp Out trigger where the sim triggers them. Emergency Exit's coarse
  refusal (any holder with a bench) is replaced by the real half-HP crossing.
- An action whose switch never happens (the user fainted, or the bench is empty) does what the sim does, and the
  declared replacement is simply unused.
- **Must prove:** each move into a hit and into a miss, an Eject Button and an Eject Pack triggering together on one
  hit, and Emergency Exit crossing half from a residual.

### S4 as built (2026-12-17)

Everything in the phase is built except the two end-of-turn triggers: Emergency Exit crossing half from a residual,
and an Eject Pack still waiting at the end of the turn. Both are refused. Their replacement comes in before the
next turn, so they belong with S5. The "must prove" item for a residual crossing moves there with them.

66 scenarios in `src/test/pivot.test.ts` match the sim. Each of these was broken on purpose and a scenario caught it:

- the battle-ending KO
- the declared replacement
- Mirror Armor
- Chilly Reception landing
- the `noCopy` filter
- Shed Tail's boosts and Substitute HP
- Eject Button cancelling a U-turn
- Eject Button yielding to Dragon Tail
- the Parting Shot exception for Eject Pack
- Eject Pack passing up its only try while a forced switch is pending
- Eject Pack firing on a switch-in
- Emergency Exit under Sheer Force
- Emergency Exit from Life Orb
- Emergency Exit from Stealth Rock on a switch-in

- **The replacement** is declared on the move action (`{move, replacement}` in the spec, by team index). It is
  refused if it names an active or fainted Pokémon. With no replacement declared, the only able bench Pokémon comes
  in; with two or more able, the switch is refused. The oracle now answers the sim's mid-turn switch request from
  the scenario's declared replacements. Before this, `runTurn` silently snapshotted a half-run turn.
- **The mark.** A move that did something sets `leaving` (slot, cause, replacement), as the sim sets `switchFlag`.
  This happens even when it knocked out its target or hit a Substitute. After the action, drags run first, then the
  marked Pokémon switches out with no Update before leaving. Nothing switches once the battle is over: knocking out
  the last foe ends it before the request.
- **Moves.** Parting Shot switches only when a drop landed or the target has Mirror Armor. Teleport and Baton Pass
  fail with nobody able to come in. Chilly Reception switches even when the snow fails.
- **Baton Pass** hands on boosts and every volatile without `noCopy`. Gastro Acid, Power Trick and Power Shift are
  refused, because the sim changes them as they are copied (`onCopy`, which the data layer strips).
- **Shed Tail** fails at half HP or less and behind a Substitute. It pays `ceil(max/2)`, sets a Substitute of
  `floor(max/4)`, and passes only that Substitute.
- **Eject Button** (`ejectsHolder`) acts after the hit, alongside Red Card. It spends itself, marks the holder with
  the replacement from the holder's own move action, and cancels the attacker's pending U-turn, as the sim clears
  the attacker's flag. It gives way to a drag that has already been marked. Sheer Force stops it, and a Substitute
  keeps it from firing.
- **Eject Pack** (`ejectsWhenLowered`): any stat drop that actually lands sets an `ejecting` mark on the battle,
  as the sim sets the item's `eject` state. Parting Shot's own drops don't count. The pack is spent:
  - after every move, before drags (the sim's `onAnyAfterMove`)
  - after every switch-in's entry effects (`onAnySwitchIn`)

  It gets one try. If another forced switch is pending, the try is spent and the pack stays, as the sim has done since
  `@pkmn/sim` 0.11. So Close Combat into an Eject Button sends the target out, and the attacker keeps its pack. Each switch can
  queue another, so `pivoted` runs again after every switch. Switch actions also run it.
- **Emergency Exit and Wimp Out** fire when HP crosses from above half to at most half, at the sim's checkpoints:
  - the attacker, after the hits (Rough Skin, Rocky Helmet), after recoil, and after Life Orb
  - the target, after Eject Button and Red Card, unless Sheer Force stops it. The check reads HP after berries,
    so a Sitrus Berry that heals the holder back over half keeps it in.
  - a Pokémon switching in, after hazards, on a switch action or a self-switch, but not on a drag, because the sim
    runs the dragged Pokémon's entry outside the action that checks

  Each crossing clears every other pending switch and marks its holder, as the sim clears every `switchFlag`. Run
  in the sim's order, that gives the sim's winner when an attacker and a target both cross. The old blanket refusal
  at the start of the turn is gone.
- **The oracle** fills a missing replacement after a switch action with the Pokémon that just left, when it is the
  only one able.
- **Still refused:**
  - two Pokémon switching themselves out after one action, or two Eject Packs ready at once
  - a self-switch ahead of a foe's Pursuit
  - Eject Button among several targets of a spread move, or two targets of one spread move crossing half
  - Emergency Exit crossing half from a residual, and an Eject Pack still able to fire at the end of the turn (S5)

## Phase S5 — replacing a knockout

- `nextTurn` and `projectLine` take the replacements for fainted Pokémon. They send them in, faster first, and run
  entry effects before ordering the turn, as the sim does before the next turn's choices.
- In doubles, two replacements at once enter in speed order.
- The end-of-turn switches S4 refuses come in the same way: Emergency Exit crossing half from a residual, and an
  Eject Pack spent at the residual.
- **Must prove:** a line that continues through a knockout matches the sim turn by turn. So do a double knockout, an
  Intimidate replacement in doubles, and Emergency Exit crossing half from a residual.

## After this milestone

The moves that set and clear hazards: Spikes and Toxic Spikes layers (refused today as "stacks in layers"), Rapid
Spin, Defog, Court Change, Mortal Spin and Tidy Up. They only matter once Pokémon come in, and they are table work
once this milestone is done.
