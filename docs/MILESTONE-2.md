# Milestone 2 — switching

**Planned 2026-11-28.** Nothing below is built yet.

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

## Phase S2 — a switch as an action

- A side may declare a switch instead of a move. Switches resolve before moves, faster first, as the sim orders
  them.
- **Whether a switch is allowed is checked when the turn starts**, the way an unusable move is refused now.
  Trapping decides it: Arena Trap, Shadow Tag, Magnet Pull, the partial-trapping volatiles, Ingrain, and the
  exceptions (Shed Shell, a Ghost type, a foe that shares Shadow Tag).
- Pursuit either answers here (it acts first on a switching target and doubles its power) or keeps refusing by name.
  Decide when this phase starts, from how much the queue model needs to change.
- **Must prove:** a switch into a hit, a double switch, a switch blocked by each trap, and Stakeout and the
  activeTurns-gated abilities against a Pokémon that just came in.

## Phase S3 — forced out

- Roar, Whirlwind, Dragon Tail, Circle Throw and Red Card branch evenly over the Pokémon able to come in.
- Suction Cups, Ingrain, a commanding or commanded Pokémon, and an empty bench stop it, as in the sim.
- **Must prove:** an even branch over a two-Pokémon bench, each blocker, and Dragon Tail's damage landing before the
  drag.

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

## Phase S5 — replacing a knockout

- `nextTurn` and `projectLine` take the replacements for fainted Pokémon. They send them in, faster first, and run
  entry effects before ordering the turn, as the sim does before the next turn's choices.
- In doubles, two replacements at once enter in speed order.
- **Must prove:** a line that continues through a knockout matches the sim turn by turn. So do a double knockout and
  an Intimidate replacement in doubles.

## After this milestone

The moves that set and clear hazards: Spikes and Toxic Spikes layers (refused today as "stacks in layers"), Rapid
Spin, Defog, Court Change, Mortal Spin and Tidy Up. They only matter once Pokémon come in, and they are table work
once this milestone is done.
