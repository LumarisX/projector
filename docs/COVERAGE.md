# Coverage — what is missing, and what it would take

An inventory of everything gen 9 has that this does not answer yet, with a difficulty for each class
of gap. Written to answer one question: **what can be picked up now, and what is waiting on something
else being built.**

Measured 2026-09-15 by running every gen 9 move through `executeMove` — a level 50 Mew holding no item
against a level 50 Blastoise, a pairing with no type immunity either way — and grouping the refusals, and
by scanning the dex for abilities and items absent from the tables. Every count below is derived, not
remembered, and every count will drift as entries are added — regenerate rather than trust it, and say
which pairing you probed with, because a probe that shares an immunity with the move under test reports
a type chart as a gap.

## Where it stands

| | supported | not yet | |
| --- | --- | --- | --- |
| moves | **330** of 685 | 355 | 262 of 471 damaging (56%), 68 of 214 status (32%) |
| abilities | **72** | 239 | standard gen 9 only; past-gen entries excluded |
| items | **32** | 222 | *not* gen 9 only — five of the 32 are past-generation, see below |
| conditions | **37** | 57 | distinct ids a gen 9 move can set that the table has no entry for |

Nothing in the "not yet" column answers wrongly — all of it refuses with a reason. That is the property
this document exists to keep true.

## Boosts landed, and what came with them

The mechanism this document ranked first is built: a move can move a stat. **214 moves to 330 on the same
probe** — 195 to 262 damaging, 19 to 68 status — which is every reachable move in the "roughly 130" estimate
below plus the secondary and self-effect moves that were refused only because their boost half could not be
applied. `src/turn/boosts.ts` is the whole mechanism: cap each stat against the table the target opened with,
let the entries at the target decline it, apply what survives, and let the entries at the target answer each
stage that actually moved. A move whose every stat is already at its ceiling fails rather than succeeding
silently, which is what `landed` now reports.

Four sites feed it, all read off `@pkmn/dex` rather than named in code: a status move's own `boosts`, a
damaging move's `self.boosts` applied per hit, a secondary's `boosts` and `self.boosts`, and `selfBoost`
applied once the move is done. `src/turn/boosts.test.ts` compares twenty-six of them against the sim.

**Three entries were sitting in the tables as inert and were not, and boosts made them live.** Clear Body
declines a foe's drop; Mist declines one for the whole side unless the move infiltrates; Defiant and
Competitive answer *each* dropped stat with two stages of their own, so a two-stat drop like Tickle buys
Bisharp four. All four are implemented and each has a differential scenario. Nothing about this class was
visible before, because a boost had nowhere to be applied.

**Six entries refuse rather than answer, deliberately.** Own Tempo, Oblivious, Inner Focus and Scrappy each
decline exactly one thing — Intimidate's attack drop — and Intimidate cannot fire without switching, so they
are inert in practice and marked `unreviewed` until switching makes them decidable. Substitute and Protect
are the two that matter: neither declares a boost handler in the dex, so the census will never ask for them,
but both stop a drop from ever reaching the target and both are `unreviewed: ['hit', 'boost']` for that
reason. *Protect also over-refuses,* and that is recorded rather than hidden: it refuses a Pokemon's own
self-boost while it carries a standing Protect, which nothing in a normal turn produces but a hand-built
state can.

**Diamond Storm stays refused, for a reason worth keeping.** Its self-boost is gated on a 50% chance, and it
also carries a secondary that `@pkmn/data` strips to `{}`. Rather than model a chance that no other gen 9
move declares, both refuse — and an empty secondary now says it was stripped instead of saying it had no
chance to read, which is a different and more useful complaint.

## Two corrections landed while counting this

Both were silent wrong answers inside the *supported* set, which is the worse half to have them in.
`FINDINGS.md` carries the full account of each.

**Eighteen moves dropped their effect on the target.** The eight partial-trapping moves and Smack Down
applied no volatile, Dragon Tail and Circle Throw forced no switch, and Scald's thaw and Feint's
protect-break were ignored. Every field was covered for status moves and for self-directed effects;
nothing covered a *damaging* move's effects on its *target*. They refuse now — conditionally for the two
that only matter against a frozen or protected target, so Scald stays answerable — and `carried.test.ts`
re-derives the list from the dex. The 203 above is the count after that fix; it was 214 before.

**Eight abilities and three conditions were declared inert and were not.** Protean and Libero change the
user's type and were giving no STAB; Water Absorb, Volt Absorb and Flash Fire took damage from types they
are immune to; Synchronize reflected no status; Serene Grace did not double a secondary's chance;
Infiltrator did not bypass a screen; and a standing Substitute, Protect or Psychic Terrain was ignored.
All were confirmed against the oracle, all now refuse, and the census signature list was widened so it
finds this class by itself — which is what turned up the three conditions, none of which the hand probe
had thought to check. Those entries are still counted as supported below; they refuse for the hooks they
would corrupt, which for Protean and the three absorbers is every hook.

*Psychic Terrain now over-refuses,* and that is recorded rather than hidden: it is only wrong for
priority moves, but it refuses for any damaging move until the check is made conditional on priority.

## Every supported entry now has a differential scenario

`CONSOLIDATION.md` C1 landed 2026-09-15, which is the gate this document put in front of its own bulk table
work. All 141 entries are in `src/test/scenarios.ts` and swept against the sim in 23 seconds. **Three things
fell out of the first run, and they change what the table above means.**

**Levitate was a silent wrong answer.** It sat here as supported and inert, and Ground moves went straight
through it. It refuses now, through the same clause that refuses a type-chart zero. Air Balloon — the same
mechanic — had already been found and closed at the entry rather than at the mechanism, which is why its
neighbour stayed wrong.

**Three choice items answer with a state the sim does not produce.** Choice Band, Specs and Scarf leave no
`choicelock`, so the turn is right and the resulting state is not. The difference is pinned by a
characterization scenario rather than papered over; modelling the lock belongs with the 58 items below that
consume or lock.

**Five of the 32 supported items do not exist in gen 9** — Lax Incense, Leek, Lucky Punch, Macho Brace and
Stick. The line above claiming gen 9 only was wrong for items, and is corrected.

Thirteen entries have no scenario that settles them and `npm run todo` lists every one with its reason: the
five past-generation items, Intimidate and Sand Stream (the oracle cannot build a battle in which an entry
ability has not already fired), Skill Link and Loaded Dice (a five-hit move enumerates past the leaf budget),
Insomnia (nothing modelled can inflict sleep), and the three choice items.

*Do not read a green sweep as proof a scenario is good.* `FINDINGS.md` records the first attempt at
Multiscale's polarity proof, which passed while testing nothing because both sides were at full HP — a
scenario has to be asymmetric in whatever the hook reads, and containing the entry is not enough.

## The difficulty scale

| | what it means |
| --- | --- |
| **L1** | a table entry using hooks that already exist. No engine change. |
| **L2** | one mechanism in the turn path, after which a large batch becomes L1. |
| **L3** | a subsystem that is not built — switching, doubles, volatiles with their own behaviour, forme changes, item and ability manipulation. |
| **L4** | out of scope by decision, or permanently refused. |

## Moves, by why they refuse

| count | why it refuses | level | |
| --- | --- | --- | --- |
| 189 | carries a handler `@pkmn/data` strips | L3 | each one is hand-modelled; the data layer gives nothing to work from |
| 32 | a status move that changes the battle in an unmodelled way | L2 | what is left after the boost moves came out |
| 25 | a secondary that sets a volatile | L2 | mostly flinch — the largest single batch left |
| 24 | works out its own base power | L2 | Acrobatics, Gyro Ball, Facade, Hex, Electro Ball — one formula each |
| 13 | leaves a volatile on its own user | L3 | recharge and the locked-move family |
| 9 | carries a volatile to its target | L3 | the trapping family and Smack Down |
| 6 | sets a volatile alongside its boosts | L2 | Charge, Defense Curl, Minimize, Flatter, Swagger, Tar Shot |
| 5 | works out its own secondary effect | L3 | |
| 4 | one-hit KO | L4 | |
| 4 | two or more secondary effects | L2 | the fang moves and Triple Arrows |
| 4 | works out the damage it deals | L4 | Endeavor, Final Gambit, Super Fang, Ruination |
| 4 | aims at an ally | L3 | doubles — now including Coaching and Aromatic Mist |
| 4 | aims at whoever last hit its user | L4 | Counter, Mirror Coat, Metal Burst, Comeuppance |
| 3 | uses a move drawn at runtime | L4 | Metronome, Copycat, Sleep Talk — permanent |
| 3 | decides at random what it does | L4 | Fickle Beam, Present, Shell Side Arm |
| 3 | switches its user out | L3 | U-turn, Volt Switch, Flip Turn |
| 3 | checks accuracy on every hit | L2 | Triple Kick, Triple Axel, Population Bomb |
| 3 | works out what it aims at | L4 | |
| 2 | drags its target out | L3 | Dragon Tail, Circle Throw |
| 2 | faints its user | L3 | |
| 2 | stacks in layers | L2 | Spikes, Toxic Spikes — the layer counter is the whole gap |
| 2 | a room that is not reviewed for residual | L2 | Magic Room, Wonder Room |
| 2 | fixed damage | L2 | Seismic Toss, Night Shade |
| remainder | one-offs | | Chilly Reception, Chloroblast, Fairy Lock, Heal Bell, Diamond Storm, Memento, Toxic Thread |

## The two mechanisms that unlock the most

Ranked by moves-per-mechanism, and both have most of their machinery already present. The third —
applying a boost table, which this list used to open with — is done; see the section above.

**1. A volatile as a secondary effect — 25 moves, most of them flinch.** Air Slash, Iron Head, Astonish,
Bite, Dark Pulse, Zen Headbutt. `flinch` is *already* a supported condition carrying a `prevents` hook,
and `secondary.ts` already applies statuses with their own state; what it refuses is a secondary whose
field is `volatileStatus` rather than `status`. Flinch alone is most of the batch and needs no new
condition. **L2.**

**2. A primary status move — 12 moves.** Thunder Wave, Will-O-Wisp, Toxic, Spore, Hypnosis, Glare.
`takesStatus`, `statusStates` and `afflicted` all exist and are used by secondaries; accuracy already
runs for status moves. The gap is that `statusMove()` only knows how to set a side condition or a field
condition. **L2, and the cheaper of the two.**

Those two together move roughly 37 moves out of the refused column, on machinery that is mostly
written. Everything else on the move list is either one formula at a time or a subsystem.

## Abilities — 239 unsupported

| count | class | level |
| --- | --- | --- |
| **86** | every hook it claims already exists, and nothing about it needs a subsystem | **L1** |
| 69 | fires on entry or exit — Intimidate, Drought, Drizzle, Regenerator, Trace | L3, waits on switching |
| 53 | claims no hook this engine consults, so it would be inert anyway | L1, add to `NEUTRAL` after confirming |
| 12 | reads or affects an ally | L3, waits on doubles |
| 12 | swaps abilities, items or volatiles around | L3 |
| 5 | changes forme | L3 |
| 2 | traps the foe | L3 |

*The split above was classified by hand before the boost hook existed, and the boost hook moved entries
out of the bottom row.* Fifteen unsupported abilities claim it: Big Pecks, White Smoke, Full Metal Body,
Hyper Cutter, Keen Eye, Illuminate, Mind's Eye, Contrary, Simple, Flower Veil, Guard Dog, Mirror Armor,
Opportunist, Rattled and Ripen. The first nine are L1 rows against a hook that already exists.

**The 86 are the pick-up-now list**, and they are ordinary table rows: Aerilate, Analytic, Defeatist,
Dragon's Maw, Dry Skin, Filter, Fur Coat, Gale Wings, Heatproof, Ice Scales, Marvel Scale, Neuroforce,
Normalize, Overcoat, Sand Force, Solid Rock, Tinted Lens, Water Bubble and so on — damage multipliers,
priority changes, residual immunities. `npm run todo` prints the live version of this list grouped by
hook, which is the order to work in: one hook at a time, with a differential scenario per entry.

Worth noting that **Heatproof is in that 86** — the ability `FINDINGS.md` opens with as the most
expensive bug the predecessor had. It is unsupported here rather than wrong, which is the intended
difference, but it is also the reminder that the differential scenario is what proves polarity.

## Items — 222 unsupported

| count | class | level |
| --- | --- | --- |
| **59** | every hook it claims already exists | **L1** |
| 93 | claims no hook this engine consults | L1, confirm and mark inert |
| 58 | consumes, swaps or locks something — berries, Choice items, Booster Energy | L3 |
| 11 | fires on entry | L3, waits on switching |
| 1 | traps | L3 |

*Four unsupported items claim the boost hook* — Clear Amulet, Adrenaline Orb, Eject Pack and Mirror Herb.
Clear Amulet is the L1 one; the other three consume or force a switch and belong with the 58.

The 59 are the flattest work in the whole inventory: the type plates and orbs, Charcoal, Black Belt,
Mystic Water and the rest of the type boosters, Muscle Band, Wise Glasses, Punching Glove, Expert Belt's
neighbours, Zoom Lens, Quick Claw, Focus Band, Flame Orb, Toxic Orb, Light Ball, Iron Ball, Lagging
Tail, Shell Bell, Soul Dew and the three masks. Most are a single multiplier.

The 58 that consume or lock are worth grouping into one piece of work rather than one entry at a time:
berries all need the same "consume on a condition, then be gone" shape, and Choice items need a lock
that survives the turn.

## Conditions — 57 missing

Every one is a condition a gen 9 move can set that the table has no entry for at all. They divide the
same way:

- **Volatiles with their own behaviour** — Leech Seed, Yawn, Salt Cure, Encore, Disable, Torment,
  Taunt's neighbours, the protect family, `partiallytrapped`, `lockedmove`, `mustrecharge`. Each is a
  small state machine of its own, and several are the only thing standing between a batch of moves and
  being answerable. **L3 individually, but the cheap ones are worth taking first.**
- **Slot conditions** — Wish, Healing Wish, Revival Blessing. The state model has no slot conditions at
  all, and all three are about a Pokémon that is not out yet, so they follow switching. **L3.**
- **Doubles-only side conditions** — Wide Guard, Quick Guard, Mat Block. **L3, with doubles.**

## What to pick up now

In order, by return over effort:

1. **The 59 items and the 86 abilities.** Pure table work at L1, no engine change, and each entry lands
   next to a differential scenario. This is the largest honest increase in what the projector answers.
   **Boosts raised the stakes on this one:** the seven abilities that decline a drop outright — White
   Smoke, Full Metal Body, Hyper Cutter, Big Pecks, Keen Eye, Illuminate, Mind's Eye — the Clear Amulet
   that does the same, and Contrary and Simple, which invert or double one, are refused as unsupported
   today rather than answered. The hook they need already exists and Clear Body already uses it.
2. **Primary status moves.** L2, the smallest of the remaining mechanisms, and it turns twelve of the
   most commonly used status moves in the game on.
3. **Volatile secondaries, starting with flinch.** L2, 25 moves, and flinch is already modelled.
4. **Variable base power, one formula at a time.** L2 but mechanical — 24 moves, each independently
   testable against the sim.

Everything after that waits on a subsystem, and the subsystem order is switching first (69 abilities, 11
items, the selfSwitch moves, hazards finally mattering), then doubles.

*Do not add a table entry without a differential scenario.* The census and the reachability assertion
prove a hook is consulted; only a run against the sim proves it is consulted from the right side. **C1 and
R1 both landed 2026-09-15**, so the scenario registry is the place a new entry goes, the sweep fails until
it has one, and the generator draws it into combinations as soon as it is settled. **The gate in front of
the work above is open.**

*R1 changed what the supported set means, so re-read the counts above with this in mind.* It found seven
more defects, two of them the `heatproof` class — `modifySTAB` and `basePower` were read from **both**
sides, so a defender's Adaptability raised the attacker's STAB. Five moves also moved out of the answered
column: Body Press (its offensive half reads a defensive stat, which collides with every hook that infers a
side from the stat's name), Gigaton Hammer and Blood Moon (`cantusetwice`, and nothing here models a
disabled slot), and Sunsteel Strike, Moongeist Beam and Photon Geyser (`ignoreAbility`, refused only when
the target's ability actually declares a hook). Four moved *into* it, answering correctly for the first
time: Psyshock, Psystrike, Secret Sword and Foul Play.
