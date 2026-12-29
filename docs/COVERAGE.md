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
| moves | **393** of 685 | 292 | 308 of 471 damaging (65%), 85 of 214 status (40%) — recounted 2026-10-09 |
| abilities | **320** (all) | 0 | every ability in the gen 9, past, CAP and future data has an entry, and no table entry refuses a hook it has not been reviewed for (`npm run todo`), counted 2026-11-27 |
| items | **77** | 177 | *not* gen 9 only — five of the 77 are past-generation, see below |
| conditions | **37** | 57 | distinct ids a gen 9 move can set that the table has no entry for |

Nothing in the "not yet" column answers wrongly — all of it refuses with a reason. That is the property
this document exists to keep true.

## What a strike answers (2026-12-28)

`strikeDamage` accepts more than the table above, because a move's side effects do not matter to it. It answers every
damaging move, item and ability in the server's gen 9 rulesets (Paldea Dex, National Dex, Z-A National Dex) and its
Champions ones, in singles and doubles. What is left refuses because the battle described could not exist (Ogerpon terastallized
into another type, a White Herb that would already be spent, Castform-Sunny without the sun), with the exceptions below.
A Substitute (`{id: 'substitute', state: {hp}}`, a quarter of max HP when unstated) takes hits until it breaks, and `knockout`
counts the uses that break it. The damage shown is the roll, not what the Substitute had left.

Bide, Comeuppance, Counter, Metal Burst and Mirror Coat answer the move the foe declares: its damage to the user is worked
out first, then returned. The foe is taken to have struck first (twice, for Bide). A roll that knocks the user out returns
nothing, and so does a hit its Substitute took.

Still refused:

- those five moves when the foe declares a status move or another of the five, since there is no damage to return
- a Maranga or Kee Berry against Shell Side Arm when both of its sides are level
- Parental Bond with a move that changes a defence or a type between its two hits (Lumina Crash, Burn Up)

Four tests compare it with the sim:

- `strike.test.ts`: every move, roll for roll, in named fights.
- `sweep.test.ts`: random fights in gen 9 with its past data and in Champions: moves, species, Megas, abilities, items,
  statuses, boosts, weathers, terrains and Tera types. `SWEEP` sets how many, `SEED` which ones, and `FOCUS` names
  abilities to give half the Pokemon. Run `FOCUS` after touching an ability. Singles and doubles, the doubles both with partners seen
  and with partners outside the projection. The moves that return damage have a sweep of their own.
- `repeated.test.ts`: how often repeated uses knock out, against 700 played battles each. Singles only.
- `returned.test.ts`: the five moves that return damage, Bide over whole turns, and Dragon Darts in doubles.

`src/words/words.test.ts` pins the lines `strikeInWords` writes.

Since `@pkmn/sim` 0.11.3 (December 2026) the Champions layer also holds the balance changes of Champions 1.3.0 that touch a
turn: Toxic Boost doubles, Stalwart passes a Substitute, and a Flash Fire boost outlasts the ability. Special Order is
checked against the sim in `champions.test.ts`.

## Three kinds of quiet entry (2026-11-28)

An entry with no hook of its own is one of three things, and the tables now say which:

- `INERT`: nothing it does is in scope (Frisk, Ball Fetch, No Ability, Illusion).
- `governedBy('<file>')`: an engine step reads it by id instead of through a hook (Magic Room and Wonder Room in
  `mechanics/scope`, Trick Room in `turn/speed`). `tables.test.ts` fails if the named file stops reading it.
- `awaiting('<phase>')`: inert until that piece of `MILESTONE-2.md` (or Stellar Tera, or quarter-health berries)
  exists. `npm run todo` lists them by phase, so "supported" no longer hides work still to do.

## Nothing refuses a hook it has not been reviewed for (2026-11-27)

`npm run todo` lists no unreviewed hooks now. The 12 entries that refused one are modelled, and so is Commander's commanding
state. The edge cases are in `src/test/abilities.test.ts`.

- **Zen Mode's end** acts only on a standing holder, and Zen Mode cannot be suppressed, swapped or overwritten. So it is
  reached only by switching out. It is a `CANNOT_BE_REACHED` exemption gated on the switching moves.
- **Infiltrator** (`infiltrates`): `modified` marks the move `infiltrates`. Reflect, Light Screen, Aurora Veil, Safeguard and
  Mist already read that mark, and Substitute now does too.
- **Air Balloon**: Ground immunity was already in `grounded`. A damaging hit now pops it through a new retort, `pop`. The
  item goes without `lastItem` or `usedItemThisTurn`, since the sim clears it directly, but Unburden and Symbiosis still
  answer. It also pops when a Substitute takes the hit (`popsBehindSubstitute`, the sim's `onAfterSubDamage`).
- **Magic Room**: `itemIgnored` returns true for every held item except the primal orbs. That also fixes Klutz, which
  ignored a primal orb before. A choice lock is not enforced while the item is ignored, as the sim's `choicelock` skips it.
  Starting Magic Room runs `End` on every active item, and no supported item does anything on `End`.
- **Wonder Room** (`storedStat`, `defencesSwapped`): damage and confusion read the other defensive stat's stored value, and
  boosts and modifiers stay with the stat asked for (`calculateStat`). Download keeps the stored stat and swaps the boosts
  instead (`getStat` unmodified). That Download case has no differential scenario.
- **Protean, Libero** (`shiftsType`, tracked `abilityState.protean` / `.libero`): `typeShifted` runs at the sim's
  PrepareHit.
  - It comes after TryMove, the target check and the move's own `onTry`, and before Protect, Magic Bounce, immunity and
    accuracy.
  - It runs for status moves too. For Protect it runs only when the stall roll holds, and for the guards only when
    something still moves.
  - Ally Switch, whose counter is decided inside the same step, refuses.
  - It acts once a switch-in. It is skipped when the holder already has that single type, is terastallized, or is
    Arceus or Silvally.
- **Substitute** (`intercepts`, `behindSubstitute`, `substituteStruck`):
  - A status move stops at the end of `tryHit`, after Protect and the absorbing abilities, unless it bypasses subs:
    sound moves, `bypasssub`, Infiltrator.
  - A damaging move computes its damage with no resist berry (`Landing.substitute`), and the sub absorbs up to its HP.
  - Recoil and drain come from what the sub took, and the drain rounds up, as the sim's handler does.
  - Self drops, Life Orb, Magician and self boosts still apply.
  - Secondaries, contact and on-hit effects, Berserk, Color Change and Pickpocket do not.
  - Refused for now: a multi-hit move or Parental Bond into a sub, a spread move with a sub among its targets, and
    Disguise or Ice Face behind a sub.
  - `charged` used to rebuild the landing from crit and type alone, which dropped the flag. It now takes the landing.
- **Commander** (`commanding`, `commanded` marked `governedBy`; `commanding()` in scope):
  - A commanding Tatsugiri takes no action and does not mega evolve. The oracle sends `pass` for it.
  - Every hit check misses it (`onInvulnerability: false`), Perish Song included. Helping Hand is the one exception.
  - Neutralizing Gas does not reach it.
  - The command ends at the faint point after its Dondozo falls (`commandEnded` in `fallen`).
  - A turn that starts with a Tatsugiri beside a Dondozo refuses unless both volatiles are already there. Starting a
    command mid-turn still refuses.
- **Embody Aspect** (`embodies`, tracked `abilityState.embodied`): when its ability starts, a terastallized Ogerpon Tera
  forme takes the boost once. Within a turn that happens only when Neutralizing Gas ends, which is what the four scenarios
  compare. A turn that starts with an exposed, terastallized Ogerpon not yet embodied refuses.
- **The oracle builds terastallized Pokémon now.** `ActiveState.terastallized` sets the sim's `terastallized`, and the
  snapshot shows a terastallized Pokémon's types as `getTypes()` does. This found a real bug: a terastallized attacker
  lost STAB on its own types. A Fairy-Tera Dragapult's Dragon Claw did half what the sim does.
  - STAB now counts the types it had before terastallizing.
  - A matching Tera type gives 2× and then goes through `modifySTAB`, so Adaptability gives 2.25.
  - Stellar refuses.
- **Checks.** Each new piece was broken on purpose in three rounds. Two tests were not catching anything at first, and
  were sharpened until they did:
  - The resist berry case needed a sub big enough not to break on every roll.
  - The drain case needed an odd amount, so that rounding up and down differ.
  - Two Light Screen and Wonder Room cases had aimed Shadow Ball at Snorlax, which it cannot touch.

## Every ability has an entry (2026-11-27)

The last 15 abilities from the no-handler list are in the table. `npm run todo` now reports 320 supported and none
unsupported. The 12 entries that still refuse a hook they have not been reviewed for are unchanged. The edge cases are
in `src/test/abilities.test.ts`.

- **Tera Shell** (`shells`, under `damage`): the sim's `runEffectiveness`. It applies when the holder is
  Terapagos-Terastal at full HP, the move does damage and is not Struggle, and the move is not already resisted. Then
  the move is not very effective, which takes Collision Course's boost off as well. Every later hit of the same move
  is resisted too, as the sim's `abilityState.resisted` does. `effectiveness` takes the battle as it stood at the first
  hit (`firstHit`, passed from `deliver`). Mold Breaker gets past it.
- **Dancer** (`dances`, under `copy`): the sim's loop at the end of `runMove`. `used` became `usedAs` and `danced`.
  - After a dance that did something (`landed`) and was not itself a copy, every other standing Dancer copies it,
    slowest stored Speed first. Two at the same speed refuse, since the sim breaks that tie by how long each has had
    the ability.
  - A foe Dancer aims its copy at the user. An ally Dancer aims it at the user's target when that target is on the
    other side.
  - The copy runs the move by id through `attempted`, so paralysis, flinch, sleep and Gravity still apply. It goes
    through `resolvedFrom`, which runs the refusal checks and `modified` like any other use. It spends no PP, sets
    no `lastMove` and is not counted as moving. Choice items and Gorilla Tactics still lock onto it.
  - The copy stops once the battle is over, and a fainted Dancer is skipped.
  - In doubles, a dance that was drawn away from its declared target refuses when an ally Dancer would copy it.
- **Persistent** (CAP, `lengthens`): Gravity, Heal Block, Magic Room, Safeguard, Trick Room and Wonder Room last 7
  turns and Tailwind 6, read off each condition's `durationCallback`. `conditions.test.ts` now holds abilities to the
  rule it held items to: every supported reader of a duration lengthens it. That check caught Trick Room and Wonder Room
  missing from the first version.
- **Multitype, RKS System** (`typedBy`): the sim's Arceus and Silvally species conditions take the type from the held
  plate or memory, or Normal without one. A Pokémon whose forme disagrees with its item refuses at turn start. An
  Arceus-Fire with no plate is Normal in the sim. A matching forme and item is inert.
- **Imposter** (`transformsOnEntry`): an active holder refuses at turn start, since it would have transformed as it
  came in and Transform is not modelled. On the bench, or handed over mid-turn, it does nothing, as in the sim.
- **Emergency Exit, Wimp Out** (`leavesWhenHurt`): they refuse when a holder stands with a Pokémon able to come in,
  at turn start and when the ability is handed over. With no one to come in they do nothing, as in the sim
  (`canSwitch`). The sim checks for the half-HP crossing at about eight places, so a trigger-exact version waits on
  switching.
- **Quiet entries:** Arena Trap, Shadow Tag and Run Away are `awaiting('S2')` (they trap, and nothing switches within
  a turn), Suction Cups `awaiting('S3')`, Teraform Zero `awaiting('Stellar Tera')` (it acts as Terapagos terastallizes
  into its Stellar forme, which a turn does not model), and Ball Fetch and Honey Gather plain `INERT`. Suction Cups'
  census exemption is gated on Circle Throw, Dragon Tail, Roar and Whirlwind staying refused.
- **Gravity bug found on the way:** the sim's Gravity stops a gravity-flagged move in `onBeforeMove` as well as
  disabling it. The table had only `disables`, so a Gravity set mid-turn let a slower Pokémon's Splash through. It now
  `prevents` as well. The census checks at hook level, and `disables` and `prevents` share the `prevent` hook, which is
  why it went unnoticed.
- **Tests that needed an unsupported ability** now use `src/test/unknown.ts`, a mod with one ability the table does
  not know, `Unmodelled Trait`. No real ability is unsupported anymore.
- **Checks.** Each new piece was broken on purpose in two rounds, and a test failed for every one. The order of two
  Dancers at different speeds has no oracle case: one cheap enough to enumerate cannot show the order, and a damaging
  one went past the 400,000-run budget.

## Thirteen abilities that had no handler, and two new hooks (2026-11-27)

Thirteen of the 28 abilities `npm run todo` listed with no handler change a battle, so they are modelled instead of
called inert. Each has a differential scenario in `src/test/scenarios.ts`. The edge cases are in
`src/test/abilities.test.ts`.

- **Armor Tail, Queenly Majesty, Dazzling** (`forbidsFoeMove`, under `prevent`): the sim's `onFoeTryMove`. It runs
  after targeting and Pressure, and before Magic Bounce, the move's own `onTry` and Protect. `heldBack` runs at the top of
  `performed` and asks every standing foe of the user. A move with priority above 0 is stopped when its final target
  stands on the holder's side, after redirection, and for a spread move the last target struck.
  - A `foeSide` move always passes. So does an `all` move, except Perish Song, Flower Shield and Rototiller. A Prankster
    Rain Dance goes through, and a Prankster Perish Song does not.
  - A move aimed at its own user passes, and so does the holder's partner's move, since the handler is `onFoe`.
  - All three are `breakable`, so Mold Breaker passes them.
- **Stalwart, Propeller Tail** (`reshapes`, under `type`): `modified` sets `tracksTarget`, as the sim's `onModifyMove`
  does. Redirection already skipped such a move.
  - A tracking move now follows its target through an Ally Switch. `swapped` writes `followed` onto every action aimed
    at the two swapped places. `named` uses it when the move tracks and the Pokémon it follows still stands. This is the
    sim's `originalTarget`.
  - Pressure is counted on the target the move keeps, not the redirector it ignores. `ppCost` now reads the modified
    move, as the sim takes `pressureTargets` after ModifyMove.
- **Long Reach** (`reshapes`): `modified` drops the move's `contact` flag. Everything that reads contact sees the move
  without it: Rough Skin, Pickpocket, Tough Claws, the contact statuses.
- **Sticky Hold** (`keepsItem`, new hook `take`): `taken` asks the Pokémon losing the item. It keeps the item from a
  taker other than itself, unless it has fainted or holds a Sticky Barb. That covers Pickpocket and Magician. A Symbiosis
  holder gives its own item, so it passes. A move that ignores abilities (Sunsteel Strike) takes past it.
  - Knock Off, Trick, Switcheroo, Thief, Covet, Bug Bite, Pluck, Incinerate and Corrosive Gas are still refused as moves.
  - The census signature for `take` is `onTakeItem` reading `activeMove`. The plates, Booster Energy and the other
    item-lock rules stay in `takeable`.
- **Corrosion** (`corrodes`, under `status`): `takesStatus` skips the Poison and Steel immunity to poison and badly
  poisoned when the status's source holds it. That is `setStatus`'s `source?.hasAbility('corrosion')`. Every status path
  passes the source as the attacker: moves, secondaries, the contact abilities, Synchronize, and Toxic Orb on its own
  holder.
- **Spicy Spray** (Future): burns whatever damages it, contact or not, through `damagingHit`.
- **Steadfast** (`flinchBoost`, under `prevent`): flinch's `Interference` carries `flinches`. When it stops the move,
  each `flinchBoost` the flincher carries goes through `shifted` with the ability id as the cause.
- **Color Change** (`recolors`, under `hit`): the sim's `onAfterMoveSecondary`, consulted beside Berserk (`halfway`)
  after the last hit.
  - A holder that stands and is hit by a damaging move takes that move's type, as long as it does not already have it.
  - Sheer Force on a move with secondaries negates it, as it negates the whole AfterMoveSecondary event.
  - A terastallized holder, Arceus and Silvally keep their types.
- **Heavy Metal, Light Metal** (`weighs`, new hook `weight`): `weightOf` in `src/turn/power.ts` runs every `weighs` the
  Pokémon carries over its species weight in hectograms, then floors at 1. Light Metal truncates. Two weight changers on
  one Pokémon refuse, since nothing models their order. Both are `breakable`, so Mold Breaker's Low Kick ignores a
  target's Heavy Metal.
- **Checks.** Each new piece was broken on purpose in two batches, and a test failed for every one. That includes the
  `all`-move exceptions, the foe-only and partner rules, Ally Switch following, Pressure on the kept target, the fainted
  Sticky Hold holder, and Sheer Force on Color Change.
- **A Gorilla Tactics bug the new draws turned up.** The sim's `onEnd` sets `choiceLock` to `''`, and `End` runs when the
  holder faints and when Gastro Acid lands. The projector kept the lock in both cases. `abilityUnlocked` in
  `src/turn/end.ts` now runs from `ended` and from `fallen`. Generated seed 74 found it: a Regieleki knocked out after
  locking into Rising Voltage. It is also in `abilitystate.test.ts`.
- **Generated battles** no longer give an ability with a residual to a Pokémon under a Perish Song count. A count that
  ends ahead of that residual is a refusal this already documents.
- **Left with no handler (15):**
  - Inert until switching exists: Arena Trap, Shadow Tag, Run Away.
  - No effect in battle: Ball Fetch, Honey Gather.
  - The species already settles the type: Multitype, RKS System.
  - Not standard gen 9 (CAP): Persistent.
  - Need a mechanic the projector refuses: Imposter (Transform), Emergency Exit and Wimp Out (a switch mid-turn), Suction
    Cups (forced switches, which refuse), Teraform Zero (Tera).
  - Real but not yet modelled: Dancer and Tera Shell.

## Entry abilities mid-turn, and the end of Neutralizing Gas (2026-11-27)

Every entry ability a move can hand over (Skill Swap, Entrainment, Role Play, Doodle, Trace, Receiver) now acts when it
arrives. The same start effects run when Neutralizing Gas ends. Cases are in `src/test/entry.test.ts`,
`src/turn/neutralize.test.ts` and `src/turn/volatile.test.ts`. The differential scenarios hand each ability over by Skill
Swap and declare what it already did as the battle was built.

- **New start effects** (in `acted`, `src/turn/start.ts`):
  - `entryDrops` replaces `intimidates`: lower every standing foe, skipping a Substitute. The cause is the ability id.
    Intimidate is `{atk: -1}` and Supersweet Syrup is `{evasion: -1}` once a battle, so Mirror Armor reflects Syrup too.
  - `entryBoost` (Intrepid Sword, Dauntless Shield) and `downloads`. Download sums the boosted, unmodified Defense and
    Special Defense of the standing foes: Special Attack if Defense is the lower or they are equal, else Attack.
  - Ally effects for doubles: `copiesAlly` (Costar copies boosts and the four crit volatiles, as a direct write),
    `clearsAllies` (Curious Medicine) and `hostsAllies` (Hospitality heals a quarter).
  - `clearsScreens` (Screen Cleaner, both sides) and `curesOnEntry` (Pastel Veil: itself and its allies).
  - Weather on start: `suppressesWeather` (Air Lock, Cloud Nine) reruns `weatherChanged`. An entry with `weatherChanges`
    (Forecast, Flower Gift) rechecks its own forme, which a Castform handed Forecast used to miss silently. `paradox`
    (Protosynthesis, Quark Drive) reacts at once. It is outcome-equivalent to the next update, which charges it as well.
  - `announces` (Anticipation, Forewarn) does nothing. Forewarn's `sample` draws a branch the oracle merges.
- **Once a battle.** `PokemonVitals.spent` holds the once-a-battle abilities a Pokémon has used; the sim keeps
  `swordBoost`, `shieldBoost` and `syrupTriggered` on the Pokémon. It defaults to the ability an active Pokémon starts
  with, and `PokemonSpec.spent` overrides it. The oracle reads and writes the three flags (`SPENT_FLAGS`).
- **End effects** (`src/turn/end.ts`):
  - `endsVolatile` (Flash Fire, Protosynthesis, Quark Drive) removes the volatile.
  - Opportunist drops the copies it has pending.
  - Unnerve and As One's start and end only set the flag `forbidsEating` already reads.
  - Air Lock and Cloud Nine set `abilityState.ending`, recheck the weather, then clear it. The sim lifts the suppression
    for that check, so for a moment a Castform turns or an Ice Face comes back.
- **Neutralizing Gas ends** (`src/turn/restart.ts`): when its holder faints (at the faint points the sim processes,
  `restarted`) and when its ability ends (Gastro Acid, Mummy, Worry Seed and the like, `gasEnded`).
  - The holder is marked `ending`, as the sim does. Then every Pokémon whose ability is exposed (not `cantsuppress`, no
    Ability Shield, no Gastro Acid) starts its ability in speed order.
  - Refused: two that act on start at the same speed; two gas holders falling together; a gas that ends while another
    holder keeps it.
  - The old blanket refusal of a woken weather setter or entry ability is gone. The checks for effects the sim gathered
    before the gas ended remain (Sheer Force's backlash, a residual order).
- **Three sim facts this turned up**, all in `Battle.singleEvent`:
  - `End` reaches a suppressed ability (`eventid !== 'End'`). So a gas holder doused with Gastro Acid still runs the gas's
    end when it faints, and restarts every ability on the field, including ones it never held down. Applying Gastro Acid
    to a gas holder runs that end too, so `resolve` starts such a holder at `ending` (the oracle builds it that way).
  - Mold Breaker suppresses only `SwitchIn`, not `Start`. Start consultation (`UNBROKEN` in consult) ignores
    `suppressed`. A gas knocked out by a Mold Breaker user holding an Ability Shield still lets its partner's Pastel Veil
    cure that user.
  - In singles, end-of-turn effects run while a fainted Pokémon waits for its replacement. `residuals` skipped them in
    singles since the first version, so a knockout with a bench behind it lost a sandstorm, Leftovers or a burn. That is
    fixed (`residual.test.ts`).
- **Scenarios.** The weather and terrain setters (Drizzle, Drought, Sand Stream, Snow Warning, the four Surges) get
  Skill Swap scenarios under a different weather or terrain. `npm run todo` shows 12 abilities refusing a hook, down from
  34. Embody Aspect still refuses start: it acts as Ogerpon terastallizes into its Tera forme, which is not modelled.
  Zen Mode's end can never be reached (`cantsuppress`, and its holder only leaves it by fainting, when the handler bails).
- **Generated battles** leave out every ability that acts on start (`actsOnStart`) or is once a battle. The oracle fires
  them as it builds the battle, and a random draw cannot declare what they did.

## The last abilities that needed a hook (2026-11-27)

`npm run todo` lists none under "needs a hook" now. What is left is the 28 whose sim handlers map to no hook.

- **Fire Mane** (Future) is `typed('Fire', 0x1800)`, the Dragon's Maw shape at the sim's priority 5. It reads the type
  after a change, so a Weather Ball the sun turns Fire is boosted.
- **Eelevate** (Future) is Beast Boost: `getBestStat(true, true)` after a knockout by a move, and nothing once the last
  foe falls (the gen 6+ boost rule). Its `breakable` flag does nothing to its own move, since from gen 8 Mold Breaker
  never suppresses the active Pokémon. A Sunsteel Strike knockout shows that.
- **Rebound** (CAP) is Magic Bounce gated on `activeTurns === 0`, and **Mountaineer** (CAP) turns Rock moves aside under
  the same gate. `bounces` became a predicate for it. An active Pokémon's `activeTurns` is at least 1 in the sim and in
  the spec, because `endTurn` counts the turn that is starting. So both are inert until something can come in mid-turn,
  and their scenarios say so. Mountaineer's Stealth Rock clause is a `CANNOT_BE_REACHED` exemption in the census. It
  lapses if any move that brings a Pokémon in stops refusing: Baton Pass, Chilly Reception, Circle Throw, Dragon Tail,
  Flip Turn, Parting Shot, Roar, Shed Tail, Teleport, U-turn, Volt Switch and Whirlwind. No ejecting item is supported.
- **Illusion** is inert in a projection. The sim reads `pokemon.illusion` for what the foe is shown, for Transform and
  Imposter (both refused), for Z-moves, and for an Ogerpon terastallizing. Its census exemption is gated on Transform.
  The cases compare a disguised Zoroark that takes a hit, takes Gastro Acid, and takes Mummy.
- `capGen` joins `pastGen` and `futureGen` in `src/test/dex.ts`. The table test accepts CAP ids. Tests that needed an
  unsupported ability use Imposter now.

## The entry and status groups landed (2026-11-27)

What `npm run todo` listed under switching and entry, and under status, is in. Cases are compared against the oracle in
`src/test/entry.test.ts`.

- **Intimidate fires mid-turn** (`intimidates`, run in `started`): when a move hands it over (Skill Swap, Entrainment,
  Role Play, Trace) or a Pokémon mega evolves into it. It lowers every standing foe, skipping one behind a substitute.
  Boost hooks now take a **cause**, the effect behind the change, so the answers to Intimidate are real:
  - Inner Focus, Oblivious, Own Tempo and Scrappy block it. They no longer refuse every other boost.
  - Rattled answers it with +1 Speed.
  - **Guard Dog** turns it into +1 Attack (`turnsBoost`). Like the sim's priority 2, this runs before Clear Amulet and
    the other guards.
  - A copy Opportunist would take from a mega evolution refuses.
  - The oracle fires entry abilities as it builds the battle, so each scenario declares the boosts that left.
- **Mirror Armor** sends a foe's drop back to its source (`reflectsBoost`), the capped amount, stat by stat, before
  anything lands on the holder. It runs after Clear Amulet and Mist, which stop it first. It ignores its own drops and a
  drop it already reflected. An ally guard that would block the same stat refuses, since the order there is unclear.
- **Soul-Heart** gains +1 Special Attack for every Pokémon that faints while it stands (`faintBoosts`). This happens at
  the sim's faint step: after a move, after a confusion self-hit, and after each residual handler. A faint the sim
  settles later (a count that runs out) refuses.
- **A finding that affects every boost:** in gen 6+, the sim's `boost()` does nothing once the target has no foe left,
  and that count drops as each faint is processed. So Soul-Heart gains nothing from the faint that empties the foe side.
  The same rule applies to a move's `selfBoost`, which lands after the move's faints are settled. Scale Shot knocking
  out the last foe raises nothing (`foesRemain` in `src/turn/boosts.ts`). This was wrong before.
- **Comatose** blocks every status. Hex and Infernal Parade double against it, and Bad Dreams hurts it. Sleep Talk,
  Snore, Dream Eater, Wake-Up Slap, Nightmare and Rest also read it, and those moves still refuse.
- **Poison Puppeteer** confuses a target its Pecharunt poisons with a move: a status move, a spread status move or a
  secondary (`puppeted`, branching over confusion's lengths). It does nothing for any other species or for an ability's
  poisoning.
- **Liquid Voice** makes sound moves Water.
- **Desolate Land, Primordial Sea and Delta Stream:**
  - The three strong weathers are in the table. Heavy rain and extreme sun fail Fire and Water attacks
    (`forbidsMove`, read where the sim's `TryMove` runs, after PP is spent). Extreme sun still keeps off freezes.
    Delta Stream takes the Flying part out of a super-effective hit (`windShelters`), which `matchup` reads too, so
    Weakness Policy stays shut.
  - Ordinary weather from a move or an ability fails under a strong one.
  - The weather ends when its last standing holder faints, loses its ability, or is hit by Gastro Acid (`abilityEnded`
    in `src/turn/end.ts`, the one place an ability's end now acts).
  - A strong weather with no holder on the field refuses at turn start. Its duration is absent, not 0, as in the sim
    (`fresh`).
- **Truant** loafs while its holder carries the `truant` volatile, and marks the next turn when it acts. A prevention
  can now add or clear a volatile (`marks`). Sleep and freeze come first. Gaining Truant mid-turn marks a holder that
  will not move again this turn.
- **Unburden** adds its volatile when its holder uses up an item or has one taken. As in the sim, this also happens
  when the item turns out to be untakeable. The volatile doubles Speed while the holder has no item, and drops when the
  ability ends.
- **Klutz** ignores the holder's item at every consult, in residuals, for Air Balloon's grounding and for Utility
  Umbrella. Items the sim marks `ignoreKlutz` still work. Gaining Klutz with an unsupported item refuses.
- **Mimicry** takes the terrain's type at entry, whenever a move, an ability or the end of the turn changes the
  terrain, and when it starts mid-turn. It never changes a terastallized Pokémon, Arceus or Silvally. A fainted Pokémon
  now returns to its species' types, as the sim's `clearVolatile` does (`regressed`).
- **Trace** copies a foe's ability at every update and as it starts. A turn that starts with Trace facing a traceable
  foe refuses, since the sim would have copied it already. So does Trace under an Ability Shield, which stops it
  looking. Two foes with different traceable abilities refuse, since the sim picks one at random.
- **Commander** is inert unless its Tatsugiri stands beside a Dondozo in doubles. That case refuses for now: the
  commanding state (a skipped action, an untargetable Tatsugiri, a Dondozo that cannot switch) is not modelled.
- Neutralizing Gas waking any of these entry abilities refuses.

## Every forme-changing ability landed (2026-11-26)

- **A forme a Pokémon starts the turn in is worked out, not named** (`entryForme`, applied as `resolve` finishes): the
  spec names the base species and its health or the weather decides, as the sim's `onStart` and the last residual
  left it. Wishiwashi schools above a quarter (level 20 and up), Minior is a Meteor above half, Darmanitan is Zen at
  half or less (with the `zenmode` volatile the sim adds), Castform takes the weather's forme and Cherrim blooms in
  sun. Naming one of those formes refuses, as does a Zygarde at half or less that has not completed and a Terapagos
  that has not shifted. Morpeko and Aegislash may be named in either forme, as either is reachable.
- **The same rules run at the end of the turn** (`forme` residues, order 29) for Schooling, Shields Down, Zen Mode,
  Power Construct and Hunger Switch; Forecast and Flower Gift answer `weatherChanges`, now also run when weather runs
  out. Stance Change answers `stance`, read where the sim's `ModifyMove` runs, before choice locks.
- **Permanent forme changes** (Power Construct; Disguise and Ice Face keep their ability) take the forme's max HP, the
  sim's `updateMaxHp`: Zygarde-Complete's health rises by the difference. One that would hand over a different ability
  refuses. A temporary forme with other max HP refuses.
- **Shields Down** keeps every status and Yawn off a Meteor. **Flower Gift** raises its holder's Attack and Special
  Defense in sun (`reaches: 'ally'`, so a partner refuses). **Zero to Hero** and **Tera Shift** are inert, as nothing
  switches within a turn.
- Past species (Darmanitan, Wishiwashi, Zygarde, Castform, Cherrim, Aegislash) are checked through `pastGen`, gen 9 with
  past species, which the National Dex formats reach. The oracle starts a Pokémon in its forme by changing into it
  (`ActiveState.species`). Forecast with Utility Umbrella is written but the item is not supported yet.

## The hit, damage and self group landed, with ability state of its own (2026-11-26)

- **Heatproof** halves Fire attacks (`foeModifyStat`) and its burn (`scalesResidual`, a new residual hook applied
  where residual damage is dealt). **Overcoat** blocks powder moves and sandstorm and hail chip; `powderProof` now
  answers for the attacker's own powder immunity too, so an Overcoat attacker is not drawn by Rage Powder and shrugs
  off Effect Spore. **Wind Rider** takes a wind move as +1 Attack (`absorbs`) and rises when Tailwind starts on its side
  (`sideStarted` now answers with a volatile or a boost). **Damp** keeps Aftermath off from anywhere on the field,
  unless a Mold Breaker move is running; the explosion moves it also stops still refuse on their own.
- **Dark Aura, Fairy Aura and Aura Break**: `fieldBasePower`, read from every active Pokémon's ability, each aura once
  however many hold it, turned to 0.75× by an Aura Break that a Mold Breaker attacker is not ignoring.
- **Anger Point** maxes Attack on a critical hit it survives (`critTaken`, read right after the damage).
- **Berserk and Anger Shell** answer after the move's secondaries (`halfway`) when its hits took them from above half to
  half or below; against Sheer Force they do not. Their healing berries are held back from the hit to that point
  (`holdsHealingBerries`, passed to the mid-move updates as `withheld`), so the boost comes before the Sitrus. A
  confusion hit leaves the berry held in the sim until a later damage, which this does not track, so it refuses;
  Berserk under Dragon Darts counts only the last dart, so it refuses too.
- **Ability state** (`abilityState` on vitals and spec): the sim's `abilityState` keys an ability keeps, read back by
  the oracle from a fixed list (`TRACKED_ABILITY_STATE`). An entry's `tracks` says which keys and what `onStart`
  leaves in them; an ability change to or from one refuses, as the sim resets and restarts it. **Gorilla Tactics**
  (1.5× Attack, locks onto its first move like a choice item, `choiceLock`), **Slow Start** (halves Attack and Speed
  while `counter` runs, counting down at the end of turns it was in), **Supreme Overlord** (`fallen`, set by the spec,
  as the oracle starts every battle with no one fallen) and **Battle Bond** (+1 Attack, Special Attack and Speed on a
  knockout, once, `bondTriggered`; Greninja-Ash's three-hit Water Shuriken refuses).
- **Ripen** doubles a Sitrus Berry and turns a resist berry's half into a quarter; no boosting berry is modelled yet.
- **Magic Bounce** sends a reflectable status move back at its user in singles, as the sim's `useMove` (no PP, no last
  move): after Protect, ignored by Mold Breaker, once only between two holders. Hazards bouncing onto the user's side,
  doubles, and a choice item locking the holder refuse.
- Fixed on the way: the side-start and weather-change steps consulted every Pokémon's `start` hooks, so an unreviewed
  start (Unnerve, Protosynthesis) refused a Tailwind; both now read only the ability that answers. And who answers a
  damaging hit is now read from the battle before the hit: a holder the hit knocks out loses its volatiles here at
  once, so a Gastro Acid'd Lingering Aroma came back on and spread; in the sim the volatiles stay until the faint is
  settled. A generated seed found it.

## Forme changes landed: Disguise, Ice Face and Gulp Missile (2026-11-26)

- **A build carries the formes it can reach in battle** (`formes`: every battle-only forme of its base species, megas
  and primals aside), and the vitals say which one it is in (`forme`, with `permanent`). `shownBuild` picks it for
  stats, species and the snapshot. A forme change resets types to the forme's; a non-permanent one (Cramorant's)
  reverts when its holder faints, as `clearVolatile` resets to `baseSpecies`. A forme change on a terastallized
  Pokémon refuses, as the oracle cannot set one up. The sim's `abilityState.busted` is new state (`busted`), read back
  by the oracle; changing ability clears it.
- **Disguise** (Mimikyu): a hit does no damage (`damageTaken`, `hitOrder` 1, ahead of Sturdy) and marks it busted;
  the hit cannot crit and is neutral (`neutralizes`, read in `effectiveness`, so a resist berry is not eaten); the next
  update makes it Mimikyu-Busted and takes 1/8 (`transforms`, an update hook). A confusion hit counts, as in the sim,
  where it is a move effect. The damaging-hit answers still run on the zeroed hit (Rocky Helmet). The crit block has
  no case that shows it: the hit does no damage either way.
- **Ice Face** (Eiscue): the same against physical hits only, turning into Eiscue-Noice with no damage; snow or hail
  starting (`weatherChanges`, a start hook, run where a move or an ability writes the weather) brings the face back.
  The oracle cannot start a turn on Eiscue-Noice under falling snow, as setting the weather at setup restores it.
- **Gulp Missile** (Cramorant): a Surf that lands turns it Gulping, or Gorging at half health or less
  (`sourcePrimaryHit`, before damage); a damaging hit on it then spits for 1/4 of the attacker's health and a Defense
  drop or paralysis, and reverts it (`sequence` and `forme` retorts). Dive is not modelled.
- **Illusion is set aside**: it only changes what the opponent is shown, which a perfect-information projection never
  reads, and breaking it changes no state the sim reports.

## Perish Song, Attract, Instruct and the twice-in-a-row moves landed (2026-11-26)

- **Perish Song and Perish Body.** `perishsong` is a volatile that faints its holder when its count runs out
  (`faintsAtEnd`, read where a duration ends). The move asks every active Pokémon's try-hit (Soundproof) and skips one
  already counting; Perish Body starts the count on both on a contact hit, unless the attacker is already counting.
  A duration that ends skips the sim's `faintMessages`, so a Pokémon it faints is not settled yet: the residual fold
  now carries such Pokémon (`Pass.unsettled`), and the battle is over only once a residual that settles faints has
  run. So two counts ending together faint both, and a Speed Boost after a count ends still runs. A later residual
  held by the Pokémon the count fainted refuses. Fainting now also clears `hurtThisTurn`, as `clearVolatile` does.
- **Attract and Cute Charm.** `attract` remembers its source as a position (`source: "side:position"`, which the
  oracle snapshot now reads for this one volatile), starts only between a male and a female, stops its holder half
  the time at the before-move step (priority 2), and ends at the next update once its source faints (`cures` on the
  volatile itself, which update runs before abilities and items). Oblivious keeps it off; with that block removed,
  Oblivious's cure at the next update leaves the turn in the same state, so no case can see the block. The oracle
  cannot start a turn on an infatuation, so every case applies it mid-turn (src/test/attract.test.ts).
- **Instruct** repeats its target's last move, so it now answers on a move used before the projection, and fails on a
  target with none (including one full paralysis stopped). The queue can only repeat a Pokémon's chosen action, so a
  last move that differs from it refuses, and so does a doubles target still to move, whose old aim is not tracked.
- **Gigaton Hammer and Blood Moon** no longer refuse: the sim disables one only at selection, when it was the last
  move used (`usedTwiceInARow`, read where choices are checked and in the comparison's disabled slots).

## Cures landed: Mental Herb and the status-curing abilities (2026-11-26)

- **Every `cures` entry now answers** instead of refusing, in the update step (`curesHeld`). An ability clears what
  it cures; Mental Herb clears all six of Attract, Taunt, Encore, Torment, Disable and Heal Block and is used up
  (`withItemSpent`, then Symbiosis). Abilities go before items, the sim's Update `subOrder` 7 against 8.
- **A status move that lands now runs an update before the move ends**, as the sim's hit loop does for every move.
  It matters under Mold Breaker: Oblivious is still suppressed then, so a Mental Herb holder spends the herb on a
  Mold Breaker Taunt before Oblivious would have cured it.
- **A turn cannot start on what an ability cures** (`startsUncured`): Limber holding paralysis, Own Tempo confused,
  Oblivious taunted. The sim cures it the moment it is held and the oracle cannot build such a battle, so these
  refuse. A held Mental Herb is different: the sim lets a turn start with it and a Taunt, and that answers.
- Checked mid-turn through Mold Breaker: Limber, Insomnia, Vital Spirit, Immunity, Pastel Veil, Water Veil, Water
  Bubble, Thermal Exchange, Magma Armor, Own Tempo and Oblivious. The ability-before-item order has no case that
  can show it yet: the only way both cure at once is the Mold Breaker case, where the ability is suppressed.

## Disable landed, with Cursed Body and the last move a Pokémon used (2026-11-26)

- **`lastMove` is new state on every Pokémon**, the sim's `pokemon.lastMove`. It is written where the sim's
  `moveUsed` runs: after the before-move checks pass and PP is spent (`spend`), so a move stopped by paralysis,
  flinch or sleep leaves the older one in place. Fainting clears it with the volatiles (`withHp`). A spec can set it
  (`lastMove`), only to a move the Pokémon knows and only on an active one, as switching out clears it. The oracle
  sets and reads it back, so every differential test now checks it.
- **`disable` is a condition** that names the move it holds (`state.move`). It refuses that move as a choice and
  stops it at the before-move step (`onBeforeMovePriority` 7). It starts on the target's last move and fails when
  there is none, or when that move's slot has no PP left. It runs 5 turns, one less when its target still moves this
  turn or is the Pokémon moving now (Cursed Body), which is the sim's `onStart`.
- **`opens` now gets an `Opening`** (`stillToMove`, `moving`) and may return null to fail the start. Taunt reads
  `stillToMove` as before. `volatileOpened` refuses a volatile that declares `opens` unless its caller says when it
  starts.
- **The move Disable answers.** Its own try-hit (no last move) is in `OWN_TRY_HIT`, though nothing visible separates
  it from the start failing: either way the move fails and the state is the same.
- **Cursed Body** answers a damaging hit with a 3-in-10 chance of disabling the attacker's move, through a new
  `foeVolatile` retort. It skips an attacker already disabled before rolling, a future move and Struggle, and rolls
  again on each hit of a multi-hit move until it lands. It still works when the hit knocks its holder out, and the
  attacker's Aroma Veil keeps it off.
- Still refused: Magic Bounce, which is not in the ability table. (Mental Herb's cure landed the same day, above.)
- Opened up by `lastMove`: Instruct on a move used before the projection, and Gigaton Hammer and Blood Moon, both
  taken the same day, above.

## Charge landed, with Electromorphosis, Wind Power and a hook after the move (2026-11-26)

- **`charge` is a condition**: its holder's Electric moves take a 2× base power modifier (`damageOrder` 9, the sim's
  `onBasePowerPriority`); a target's charge does nothing, as `foeBasePower` is what a target answers.
- **`expires` is a new `self` hook, read after the move**, the sim's `AfterMove` and `MoveAborted`. A volatile that
  declares it is cleared from the user. The two read different moves, and so does this: `AfterMove` sees the active
  move after Galvanize or Normalize changed its type (`used` passes the resolved move), `MoveAborted` sees the base
  move (`carriedOut` passes the declared one). So a Galvanize Tackle is powered by charge and spends it, a Normalize
  Thunderbolt does neither, and full paralysis stopping a Thunderbolt spends it. A miss spends it too.
- **The move Charge answers** (`chargingOf`): its boost first, then the volatile on the user, as `runMoveEffects`
  orders them. A second Charge keeps the volatile and still raises; at +6 it still charges. Keyed on the volatile
  (`BOOSTED_ALONGSIDE`), not the move, so Defense Curl, Minimize, Flatter, Swagger and Tar Shot still refuse.
- **Electromorphosis and Wind Power** open charge on the holder through a new `volatile` retort, at
  `damagingHitOrder` 1; not on a holder the hit knocked out, as the sim's `addVolatile` refuses a Pokemon at 0 HP.
- **`sideStarted` is a new `start` hook**: when a move puts a side condition down, each standing Pokémon on that side
  is asked. Wind Power answers Tailwind, set by its holder or its partner; a foe's Tailwind does nothing.
- **The census reads three more handlers**: `onAfterMove` and `onMoveAborted` as `self`, `onSideConditionStart` as
  `start`. Nothing already in the tables was quietly ignoring them.

`src/test/charge.test.ts` holds seventeen cases. Dropping the aborted-move expiry, the side-condition notice, or
the 2× each fails the cases that should fail.

## The on-hit abilities that change the field or an ability landed (2026-11-26)

Toxic Chain, Sand Spit, Seed Sower, Toxic Debris, Mummy, Lingering Aroma, Wandering Spirit, Rattled and Innards Out,
from the `damagingHit` group of `npm run todo`. `Retort` gained `weather`, `terrain`, `layer`, `foeAbility` and
`swapAbilities`, settled in `punish.ts`.

- **Sand Spit and Seed Sower** set the field through `weatherBrought`/`terrainBrought` (`start.ts`, the same path
  Drizzle takes), so a weather already up is left as it was and Smooth Rock on the holder lengthens it.
- **Toxic Debris** writes the first layered side condition (`layerAdded` in `conditions.ts`): a layer on the
  attacker's side, or the foes' when its partner hit it, up to two. Moves that lay spikes still refuse.
- **Toxic Chain** is Poison Touch without the contact check: an attacker-side `inflict`, which Shield Dust stops.
  It and a target's on-hit ability at the same order still refuse as a speed tie, as before.
- **Mummy and Lingering Aroma** overwrite the attacker's ability through `abilitySet` (Ability Shield, abilities that
  cannot be suppressed, the End and Start events); **Wandering Spirit** goes through `abilitiesSwapped`.
- **A swap now checks `stillStanding`, not HP**, as the sim's `skillSwap` checks the `fainted` flag, which is not
  set until the move is over. A Wandering Spirit knocked out by the hit still swaps.
- **A Pokémon that faints goes back to its base ability** (`regressed` in `regress.ts`, after every action and after
  the residuals), as the sim's `clearVolatile` does at faint. This was wrong before for any ability change followed
  by a faint; Wandering Spirit is the case that showed it. A mega is put back to the mega's ability, which no
  comparison checks yet.
- **Innards Out** hurts by the damage that knocked its holder out. After a multi-hit move, or under Parental Bond,
  the sim adds every earlier hit's damage, which this does not keep, so it refuses there.
- **Rattled** answers a Bug, Dark or Ghost hit. Its Intimidate half needs a switch; the census exempts it through
  `ANSWERS_AN_ENTRY`, which holds only while Intimidate's scenario still awaits an entry.

`src/test/onhit.test.ts` holds the edge cases. Perturbing the layer cap, Innards Out's amount and Toxic Chain's
chance each fails the cases that should fail.

This group is closed: Electromorphosis and Wind Power landed with Charge, Cursed Body with Disable, Cute Charm and
Perish Body with their volatiles, and Gulp Missile with forme changes, above; Illusion is set aside.

## The residual abilities landed, with residuals that branch (2026-11-26)

Shed Skin, Healer, Bad Dreams, Moody, Harvest, Pickup, Cud Chew, Cheek Pouch and Liquid Ooze. Most of the residual
group that `npm run todo` listed roll dice or reach another Pokémon, so the residual step changed first.

- **A residual is a distribution now.** `applied`, `ran` and `weatheredAt` return `Distribution<Battle>` and
  `residuals` folds them with `flatMap`. A `Residue` can be a `chance` (Shed Skin 33/100, Healer 3/10, Harvest
  1/2 outside the sun), a `sample` (Moody, Pickup: `sampled` drops to the one option or `null`, as the sim's
  `sample` over one item decides nothing), an `onto` that settles on another Pokémon (Bad Dreams on each sleeping
  foe, Healer on its partner), a `sequence`, a `recover` that takes a spent item back, and a `chew`.
- **The sim only rolls when the roll can matter, and so does this.** Shed Skin rolls only with a status, Healer
  only for a statused partner, Harvest only with a spent berry and no item. A roll whose sides are the same state
  would merge anyway, but the hook not offering it keeps the tree the sim's shape.
- **Moody** raises one stat below +6 by two, then lowers a different one above −6 by one, each drawn evenly. The
  second draw's size depends on the first, so the pairs are not even; the residue nests a `sample` per raised stat
  rather than flattening them.
- **Bad Dreams** damages through `worn` with its own id as the source, so Magic Guard blocks it and Poison Heal
  does not convert it. It reaches every standing foe, awake ones passed over, a sleeping ally untouched.
- **`usedItemThisTurn` is on `PokemonVitals`, keyed**, for Pickup. Every place an item is spent now goes through
  `withItemSpent` (eaten, Focus Sash, Weakness Policy, Booster Energy), which sets it with `lastItem`; it clears
  where `hurtThisTurn` does. A theft (`steal.ts`) does not set it, as the sim's `takeItem` does not.
- **`chewing` is on `PokemonVitals`, keyed**, for Cud Chew: the berry and the counter the sim keeps in the
  ability's state. A berry eaten during a move starts it at 2; one eaten during the residuals (the weather update
  or the final one) at 1, the sim's `!this.queue.peek()`, so a berry that sandstorm made it eat is eaten again the
  same turn. The second eat skips Unnerve, as the sim's does. `withAbility` clears it on every ability change
  (Skill Swap, Entrainment, a mega), as the sim's `setAbility` does; fainting keeps it. The spec takes `chewing`,
  so a later turn can start from one.
- **`ate` and `chews` are new `update` hooks**, consulted in `eatenAt` between the berry's own effect and the item
  being spent, the sim's `EatItem` point. Cheek Pouch's heal lands there, which is before a resist berry's
  softened hit: `residuals.test.ts` holds the case where only that order reaches full HP.
- **The oracle starts from a spent item and a chew.** `ActiveState` takes `lastItem` and `chewing`; the adapter no
  longer refuses an already consumed item. It refuses a Pokemon that has used its item this turn, as it does one
  hurt this turn. The snapshot carries both new fields, which invalidated the whole oracle cache once.
- **Healer** was `unreviewed: ['residual']`; Wonder Room is now what `residual.test.ts` uses for that refusal.

`src/test/residuals.test.ts` holds the cases one scenario per entry cannot reach: doubles for Healer, Bad Dreams
and Pickup's draw between two foes, Moody at the stage limits, Harvest in sun and from an earlier turn, Cud Chew's
three counters. Perturbing each chance, Bad Dreams' fraction, Moody's "not the raised stat", Cheek Pouch's third,
Pickup's this-turn check and the residual-phase counter each fails the cases that should fail.

**Liquid Ooze** came along, as an `oozes` flag in the `self` hooks read off the drained Pokémon in `drained`, which
now takes whom the move drained. The drainer takes the heal as damage with `hurt`'s `punishment` cause, so Magic
Guard blocks it; it lands at full HP and when the drain knocked the holder out, as the sim's `TryHeal` runs before
either check; Mold Breaker does not break it. A spread drain heals from one foe and is hurt by the other in
target order. Leech Seed and Strength Sap are not supported; whichever lands first has to read `oozes` too.

Left from the residual group: Hunger Switch, Schooling, Zen Mode, Shields Down and Power Construct change forme.

## Assurance landed, on a hurt-this-turn mark (2026-10-30)

The first of the moves that read the turn's history. Asked for by a Champions doubles plan (Scarf Rotom-Wash
Electroweb, then Mega Tyranitar's Assurance into Mega Metagross), which until now had to be answered by stitching
stand-in moves together outside the projector.

- **`hurtThisTurn` is on `PokemonVitals`, keyed.** It mirrors the sim's `pokemon.hurtThisTurn`: set by any damage
  that goes through the sim's `spreadDamage` — a hit (`struck`, which carries the confusion self-hit too), recoil,
  crash, Life Orb, Chloroblast and contact punishment (`hurt` in `self.ts`), and residual chip (`worn`).
  `withDamage` sets it to whether the Pokémon is still standing, since the sim stores the remaining HP and a
  fainted Pokémon's 0 reads false. Direct damage (Belly Drum, Curse, Pain Split, Substitute) is already refused.
- **It clears where the turn advances** (`unhurt` in `advanced`, the sim's `endTurn`). A turn that ends the battle,
  or waits on a replacement, never advances, so the mark stays on there, as it does in the sim.
- **The oracle reads it.** The snapshot carries `hurtThisTurn`, so the vocabulary test sees it vary, and every
  comparison checks it in a finished battle. The adapter refuses a starting state that already carries one.
- **Assurance** doubles on it in `POWERS`. `power.test.ts` covers recoil, Life Orb, Rocky Helmet, a confusion
  self-hit, a user that moves first and a target that only attacked; `pairs.test.ts` a partner's hit, a spread
  hit and the untouched foe; `champions.test.ts` the plan that asked for it. Turning the doubling off fails every
  case that should double.

The rest of the history moves need their own marks rather than this one: Payback and Bolt Beak read whether the
target has moved, Avalanche and Revenge whether the user was hit by that target, Stomping Tantrum and Temper Flare
the user's last result, Lash Out a stat drop this turn.

## Spread moves into two seen Pokémon landed (2026-10-29)

Phase 2 of real doubles: a damaging spread move (`allAdjacentFoes`, `allAdjacent`) that reaches more than one
seen Pokémon now answers, in the order the sim's `trySpreadMoveHit` and `spreadMoveHit` run it.

- **Targets are the sim's `getMoveTargets` order:** the user's standing ally first for `allAdjacent`, then the
  standing foes by position (`struckBy` in `src/turn/target.ts`). Pressure counts every one of them.
- **Each target is tried, then rolled, on its own.** Protect, absorbing abilities and the rest of `tryHit` run
  per target and thread the battle; accuracy is rolled per target, and the move fails only when every target
  dropped out.
- **Crit and roll are drawn per target against the battle as the hit starts**, then applied in target order
  with Focus Sash, Sturdy and resist berries per holder. Drain heals per target; a self drop happens once;
  secondaries run per target in order; recoil and Life Orb read the total dealt.
- **Answers to the hit run left to right** (`punishedAll` in `src/turn/punish.ts`): the sim sorts
  `DamagingHit` handlers by order, then by the target's place in the list, not by speed.
- **A side with both Pokémon seen can be wiped out.** `wipedOut` used to say never in doubles. A double
  knockout now ends the battle mid-turn as the sim does: no later action, no residuals, no turn advance.
- **Refused for now:** a status move reaching more than one Pokémon (Growl, Sweet Scent), an item changing
  hands (Pickpocket, Magician) from a spread hit, and a spread move with more than one hit.
- `pairs.test.ts` adds seven sim comparisons: Hyper Voice into both foes, Air Cutter's per-target accuracy,
  Earthquake into the ally and both foes, a protected foe, a double knockout, Absorb Bulb on both foes, and
  Life Orb's single toll.
- **The oracle cannot check a spread move with a secondary in a 2v2.** Each secondary rolls `random(100)` per
  target, a 100-way branch, so Rock Slide into two seen foes went past 400,000 runs. Keep secondaries out of
  pair scenarios until the oracle can group that roll. *Grouped the same day; see the section above.*
- **The oracle no longer branches on the placeholder target in a full 2v2.** The sim draws a random foe for
  every action's nominal target; for anything but `randomNormal` it never matters, and it multiplied every
  pair scenario by 16. `placeholderTargetsWithoutChance` now covers every doubles battle.

Next: the type-immunity hit step (landed the same day, below), then Helping Hand, Follow Me and Rage Powder
with Lightning Rod and Storm Drain's redirection, then Wide Guard and the ally abilities.

## Entry abilities, Air Lock, and Protosynthesis/Quark Drive (2026-10-29)

- **Abilities whose only handler is `onStart`** (Anticipation, Costar, Curious Medicine, Dauntless Shield,
  Download, Intrepid Sword, the four Embody Aspects, Forewarn, Hospitality, Screen Cleaner, Supersweet Syrup)
  are supported as `ACTS_ON_ENTRY`: a starting state is taken as given, entry effects included, and a start
  mid-turn refuses. Klutz is left out (the sim core reads it, not a handler); Mimicry and Forecast also answer
  terrain and weather changes and are left out.
- **The four Surges, Hadron Engine and Orichalcum Pulse** start their terrain or weather mid-turn
  (`startsTerrain` beside `startsWeather` in `src/turn/start.ts`, so a Skill Swap or a mega brings it; two
  megas tied on speed that bring different field conditions refuse). Hadron Engine and Orichalcum Pulse raise
  Sp. Atk in Electric Terrain and Attack in the sun by 5461/4096 (not under a Utility Umbrella). The generator
  no longer scatters an ability that brings weather or terrain: the oracle fires it at the start of every
  battle, which a starting state without it cannot say.
- **Air Lock and Cloud Nine** suppress the weather while a standing holder's ability is not ignored, as
  `suppressingWeather` does: `weather(view)` reads nothing, so every weather effect and the weather's own
  consult go quiet, and the weather's chip at the end of the turn does not land; its countdown carries on.
  Their start and end (which fire weather-change events) refuse.
- **Protosynthesis and Quark Drive** (`src/turn/paradox.ts`, run at every Update) start their volatile when
  Sunny Day or Electric Terrain is up, recording the best stat by boosted, unmodified value (first of Attack,
  Defense, Sp. Atk, Sp. Def, Speed on a tie), and drop it when the field goes unless Booster Energy started it.
  **Booster Energy** is used up at an Update with no sun or terrain (Symbiosis can follow). The volatile raises
  that stat by 5325/4096, Speed by 1.5, while the holder's ability is not ignored. Starting and ending the
  abilities themselves refuses. `paradox.test.ts` compares six turns, among them a faster foe's Sunny Day waking
  Protosynthesis and the sun running out; taking the boost away, and breaking the tie rule, each failed it.
  The registry marks them `paired`, now honoured for items as well as conditions, since the oracle fires
  Booster Energy and the field reactions before it applies a scenario's boosts.
- The census has no signature for `onWeatherChange` or `onTerrainChange`, so it cannot see an unmodelled
  reaction to a field change; Forecast and Mimicry are the remaining abilities with one, and both are unsupported.

## Knockout boosts, Analytic, Rivalry and Stakeout (2026-10-29)

- **Beast Boost, Chilling Neigh, Grim Neigh and both As Ones** share Moxie's `knocksOut`. Beast Boost raises the
  stat highest before boosts and modifiers, first of Attack, Defense, Sp. Atk, Sp. Def, Speed on a tie, as
  `getBestStat(true, true)` reads it; As One carries Unnerve's eating block and its unreviewed start and end.
  Taking Beast Boost's stat away (always Attack) failed its comparison.
- **Analytic** (1.3× at order 21) when nothing seen is still to act, refusing when a partner outside the
  projection might be; **Rivalry** (1.25× for the same gender, 0.75× for the other, nothing for a genderless
  side, at order 24).
- **Stakeout** reads a target's `activeTurns` of 0, which only a Pokémon switched in this turn has: the
  projector counts a lead as 1 on turn 1, as the sim's `endTurn` does. It is inert until switching exists.

## Serene Grace, the type changers, Parental Bond, the Ruin abilities, and item take rules (2026-10-29)

- **Serene Grace** doubles every secondary chance its holder's move carries, those King's Rock adds included
  (`scalesSecondary`, read from the attacker in `carriedBy`, capped at 100). A chanced `self` effect still
  refuses before it matters.
- **Pixilate, Aerilate, Refrigerate, Galvanize, Dragonize and Normalize** turn the move's type through a new
  `type` hook (read from the user's ability, item, conditions and the field where the sim's `ModifyType`
  runs, in `modified`) and mark the move, so their 1.2× (4915/4096) base power at order 23 lands only on what
  they changed. The census signature is `onModifyType`. **Mega Sol** claims the weather step for its holder's
  attacks: the sun's modifier, and nothing from the weather actually up, as its fast exit does.
- **Parental Bond** declares two hits for a move that is not a status move, not already multi-hit, not flagged
  against it, and not a spread hit (`bonded` in `src/turn/hits.ts`); the second hit carries a 0.25 damage
  modifier at the spread modifier's place.
- **Sword, Beads, Tablets and Vessel of Ruin** take 0.75 off the matching stat of every Pokémon but a holder
  of the same ability, once however many holders stand, wherever the holder stands. A Ruin modifier joining two
  other chained stat modifiers refuses. The census reads a bare `if (...) return;` guard as part of a
  logging-only handler, so their announce-only `onStart` no longer counts as a start effect.
- **Item take rules** (`takeable` in `src/turn/steal.ts`) replace the blanket refusal for guarded items:
  Z-Crystals never, mega stones not from their own species (by base species, or by forme name for the
  Z-A stones), Ogerpon's masks and the primal orbs not from their species, plates, drives, memories and the
  Origin/Crowned items not when the holder or the taker is that species, Booster Energy not from a Paradox
  Pokémon. Symbiosis passes no taker. Mail, whose rule reads the move taking it, still refuses.
  `takeable.test.ts` runs every gen 9 item's own `onTakeItem` against these rules for sixteen holders and
  seventeen takers. It caught the Z-Crystals on its first run.

## Abilities change mid-turn (2026-10-29)

- **`abilitySet` in `src/turn/abilitychange.ts` follows the sim's `setAbility`**: nothing for a fainted
  Pokémon, nothing when the old or new ability is `cantsuppress`, nothing behind an Ability Shield (the only
  `onSetAbility` handler there is). The old ability ends through the `end` consult, so any ability whose ending
  is unmodelled refuses (the census already holds every `onEnd` ability to `unreviewed: ['end']`); the new one
  starts through `started`, which brings weather and refuses any unreviewed `start`. `abilitiesSwapped` is the
  sim's `skillSwap`: `failskillswap` on either side or an Ability Shield on either fails it, both end, both
  swap, the target's new ability starts before the user's.
- **The moves**, hand-modelled in `ABILITY_MOVES` with their own `onTryHit`/`onTryImmunity` checks run before
  accuracy, as the sim's hit steps do: **Worry Seed** (Insomnia, and wakes a sleeper; fails into Truant or
  Insomnia), **Simple Beam** (Simple; fails into Simple or Truant), **Entrainment** (the user's ability onto the
  target; fails on a shared ability, Truant, or a `noentrain` ability), **Role Play** (the target's onto the user;
  fails on a shared ability or a `failroleplay` one), **Skill Swap**, and **Doodle** (the target's onto the user
  and its partner, each skipped if it already has it).
- **Receiver and Power of Alchemy** take a fainted partner's ability when the faint is processed at the end of the
  move (an `inherit` hook), unless it is `noreceiver` or No Ability. A faint outside a move beside one refuses.
- `abilitychange.test.ts` compares ten turns against the sim, among them Simple Beam doubling the target's own
  Swords Dance that turn and Skill Swap starting the sun a swapped-in Drought brings. Dropping Worry Seed's
  wake-up, and switching Receiver off, each failed its case. Entrainment of Intimidate refuses at its start.

## After You, Quash, Instruct and Opportunist landed (2026-10-29)

- **Queue entries carry an `order`** (200 for a move), which the sim sorts by before priority and speed. A move
  asks for a change by writing a `Reorder` on the battle (`withReorder`, keyed, so two outcomes that differ only
  in the queue never merge); the turn loop applies it to the waiting queue and clears it before re-sorting.
  - **After You** sets its target's order to 3 and **Quash** to 201, as `prioritizeAction` and Quash's own
    `action.order = 201` do, so the gen 8+ re-sort keeps them first and last. Both fail in singles and when
    the target is not still to act.
  - **Instruct** queues a repeat of its target's move at order 3. The battle now records who used a move this
    turn (`moved`, keyed, cleared before residuals); a target that has not used one this turn last moved before
    the projection, which refuses. A move flagged `failinstruct`, `charge` or `recharge`, or a slot with no pp,
    fails.
- **Opportunist** queues every positive boost a foe gains (`copying` on the battle, through a `copy` hook read at
  every standing foe) and applies it when the move that caused it ends, after a knockout reward, as the sim's
  `onAnyAfterMove` does. A copy still waiting once an action is over, or one raised at the end of the turn (a
  foe's Speed Boost), refuses: the sim applies those at points of its residual order this does not model.
- `pairs.test.ts` and `allies.test.ts` compare five more turns; neutralising After You and Quash, and dropping
  Instruct's repeat, failed theirs, and switching Opportunist's copying off failed all four of its checks.

## The queue re-sorts after every action, and healing moves landed (2026-10-29)

- **Fixed: the order of a doubles turn ignored speed changes made during it.** From gen 8 the sim re-sorts the
  queue after every action whose successor is a move: `updateSpeed`, a fresh `getActionSpeed` for each
  queued action (priority recomputed, the fractional priority drawn at the start kept), then `queue.sort()`.
  The projector fixed the order at the start of the turn, so Icy Wind slowing a foe, Tailwind or paralysis
  landing mid-turn, or Gale Wings lost to a hit, left the rest of the turn in the old order. In the
  `pairs.test.ts` case Icy Wind drops a Salamence below Arcanine; the sim then runs Arcanine's Howl before
  Salamence's Taunt, and the projector had the Howl fail 95% of the time. `following` in `src/turn/turn.ts`
  now carries the waiting queue (each mover with its fraction) and re-ranks it with `rankedOrder` after every
  action, ties shuffled again as the sim shuffles them. Turning the re-sort off fails both cases.
- **Fixed: Taunt read "anything still to move" as "its target still to move".** That is the same thing in
  singles and not in doubles; Taunt's extra turn now reads the target in the move's `pending` list.
- **Moves that heal by a share of maximum hp** (`healingOf`): Recover, Slack Off, Soft-Boiled, Milk Drink,
  Heal Order, Life Dew; the share rounds as the sim rounds it and fails at full hp. Moves whose heal carries
  more (Roost, the weather heals, Heal Pulse) still refuse. `healing.test.ts`.
- **Moves aimed at the user and its partner** (`allies`): Howl, Life Dew, and Jungle Healing (heal a quarter
  and cure, hand-modelled) through the multi-target status path, each target tried on its own, so a Soundproof
  partner keeps out of Howl.
- **Plus and Minus** raise Special Attack beside a partner with either; **Magnetic Flux** raises every Plus and
  Minus on its side.

## Ally Switch, Symbiosis, Flower Veil, and what doubles cannot reach (2026-10-29)

- **Ally Switch** swaps its user with its partner (`src/turn/allyswitch.ts`). It carries the sim's counter: the
  first use starts `allyswitch` at 3; one inside its two turns holds one time in the counter and triples it,
  otherwise the volatile clears and the move fails. The counter is raised before the swap is tried, so in
  singles, or beside a fainted partner, it still moves. The swap exchanges the two `active` entries and the
  two committed actions, so each Pokémon keeps its own move and its declared target stays a position, as in
  the sim: a foe's move aimed at the user's old place hits the partner.
  - **The turn now orders by team member, not position** (`following` in `src/turn/turn.ts` keeps
    `TeamSlot`s and finds each one's place when it acts), so the order survives a swap.
  - **The comparison snapshot lists a side as the sim does**: the actives by position, then the bench. That
    is team order until something swaps.
  - Swapping with a partner outside the projection refuses.
- **Symbiosis** hands its holder's item to a partner that has just used one up (`symbiotic` in
  `src/turn/symbiosis.ts`), at each of the three places an item is used up: a berry eaten, a Focus Sash or other
  enduring item spent, and a used-up item such as Weakness Policy. Consulted entries now carry their
  `holder`, which the hand-over reads.
- **Flower Veil** keeps stat drops and status caused by another Pokémon off a Grass-type holder or partner
  (`allyBlocksBoost` in `shifted`, `allyBlocksStatus`).
- **Flower Gift is inert here, provably**: it does anything only for a Cherrim, and neither gen 9 nor Champions
  has one. A census test fails if either ever does.
- **Mat Block and Crafty Shield do not exist** in the gen 9 or Champions dex, so nothing here can use them.
- `pairs.test.ts` and `allies.test.ts` compare eight more turns; disabling the swap failed both Ally Switch
  turns, and disabling the hand-over failed both Symbiosis turns.

## Status moves into several Pokémon, a powder fix, and more ally abilities (2026-10-29)

- **A status move aimed at every adjacent Pokémon now answers** (`spreadStatus` in `src/turn/execute.ts`):
  Growl, Leer, Tail Whip, String Shot, Sweet Scent, Cotton Spore, Poison Gas and Teeter Dance. Each target is
  tried (Protect, absorbing abilities), checked for type and powder immunity, and rolled for accuracy on its
  own, then its stat change, status or volatile lands in target order. A spread status move with any other
  effect still refuses. Teeter Dance into Pokémon that act after it is costly to enumerate, since each
  confused Pokémon then rolls its confusion; `pairs.test.ts` keeps the dancer slowest.
- **Fixed: a powder move that changes a stat or sets a volatile ignored powder immunity.** Cotton Spore lowered
  a Grass type's Speed; the sim's `hitStepTryImmunity` stops it. `boostMove` and `volatileMove` now check
  powder as `inflictMove` always had. `immunity.test.ts` holds the singles case, which failed before the fix.
- **Battery, Power Spot and Steely Spirit** raise a partner's base power (`allyBasePower`, order 22); Steely
  Spirit raises its holder's Steel moves too. **Sweet Veil** keeps sleep off its holder and partner; **Aroma
  Veil** keeps Taunt, Encore, Disable, Attract, Heal Block and Torment off both (`allyBlocksVolatile`, read in
  `takesVolatile`). A third chained base power modifier alongside an ally's refuses, as with Friend Guard.
- Flower Veil (a Grass partner's stat drops and status, with a Synchronize special case) and Flower Gift
  (Cherrim's sun forme) stay unsupported.

## The oracle draws a secondary as one chance (2026-10-29)

The sim rolls every secondary as `random(100)` and compares it to the chance, so the oracle enumerated a
hundred values where two outcomes exist; a spread move with a secondary into two seen Pokémon went past
400,000 runs. `rolledAsChances` in `src/test/oracle/scenario.ts` replaces the battle's `secondaries` step
with one that draws `randomChance(chance, 100)` instead. That is the same draw: the sim's own `randomChance`
is `random(denominator) < numerator`, so the same value is consumed and the same branch taken, with a
certain secondary drawn as a 100-in-100 chance.

- **It stands in only for the stock step.** A mod that overrides `secondaries` keeps its own, and
  `secondaries.test.ts` pins a hash of the sim's source, so a `@pkmn/sim` update that changes the step fails
  loudly rather than drifting.
- **It is checked, not assumed.** `secondaries.test.ts` enumerates four scenarios both ways (a status
  secondary, a flinch that matters, a certain stat drop, a chance Serene Grace doubles) and asserts the same
  outcomes at the same exact odds, in fewer runs: Body Slam 3,236 runs to 100, Air Slash 3,237 to 101, Snarl
  3,237 to 69.
- Rock Slide into two seen foes and Breaking Swipe into two Rocky Helmets now compare against the sim in
  `pairs.test.ts`, in seconds; Rock Slide had run seven minutes before passing the budget.
- `enumerateTurn` takes `rolls: 'rolled'` to enumerate the sim's own step, which only that test uses.

## Wide Guard, Quick Guard and the ally abilities landed (2026-10-29)

Phase 4 of real doubles.

- **Wide Guard and Quick Guard** set a one-turn side condition through `guardMove` in `src/turn/execute.ts`:
  they fail when nothing acts after them (refusing while a partner outside the projection might), refuse when
  their side already has one, and raise their user's `stall` counter exactly as Protect does
  (`stallRaised`, split out of Protect's own raise). The conditions use `shields`, which now receives the
  move's resolved priority: Wide Guard stops a move aimed at `allAdjacent`/`allAdjacentFoes` whatever it would
  hit (so its own side's Earthquake too), Quick Guard a move above priority 0. Unseen Fist passes both, as it
  does Protect; Piercing Drill's quarter through a guard refuses.
- **An `allied` hook, read from the attacker's partner and the target's partner** (`attackerAlly` and
  `targetAlly` roles in `consultedIn`). It is a hook of its own rather than new roles on existing hooks,
  because several consumers filter those by "not the target" or "not the attacker" and would have read an
  ally as one side or the other.
  - **Victory Star** raises the accuracy of its partner's moves (`allyAccuracy`) as well as its own.
  - **Friend Guard** takes 0.75 off a hit on its partner, from any attacker, its own side included
    (`allyFoeModifyDamage`). Mold Breaker passes it.
  - **Pastel Veil** keeps poison off its partner (`allyBlocksStatus`, read in `takesStatus`), so Toxic, Poison
    Touch and Toxic Orb all meet it. Mold Breaker passes it.
  - **Sap Sipper** no longer refuses beside a partner: its ally handler answers only a Grass move aimed at its
    own side, and the only such moves aim at the party, which targeting refuses.
- **Chained modifiers from an ally refuse past two.** Two chained modifiers multiply to the same value in either
  order; three can round differently, and the sim orders them by speed. A Friend Guard or Victory Star that would
  make a third refuses rather than guess.
- The census accepts a reaching handler only when the entry declares the hook that reads it (`redirect` or
  `allied`), or it is `onAnySwitchIn` (nothing switches within a turn). No table entry declares `reaches`
  any more; the gate stays for the next ally effect that is not modelled.
- `allies.test.ts` compares twelve turns against the sim; taking Friend Guard's 0.75 away failed it.

Next: the ally effects still unsupported (Battery, Power Spot, Steely Spirit, Flower Gift, Flower Veil, Sweet
Veil, Aroma Veil) and status moves that reach more than one Pokémon.

## Redirection and Helping Hand landed (2026-10-29)

Phase 3 of real doubles: a single-target move can be drawn to a Pokémon other than the one it was aimed at,
as the sim's `getMoveTargets` runs its `RedirectTarget` event.

- **A `redirect` hook, read at every standing Pokémon's ability, item and conditions** (`drawnTo` in
  `src/turn/target.ts`). Each answer names a priority and the aim it validates against, checked as the sim's
  `validTarget` does. The highest priority wins, then the faster holder; a tie on both refuses. It runs after
  a fainted foe is turned away from, and only for moves aimed at one Pokémon (spread and side moves never
  redirect) that do not track their target (`tracksTarget`). The attacker's move context is in place while
  it runs, so Mold Breaker passes Lightning Rod by.
- **Follow Me and Rage Powder** are volatiles on their user (priority 1), drawing every single-target move
  from the other side, including one aimed at the attacker's own partner, as the sim does. Rage Powder lets a
  Grass type through. Both fail in singles (`TRIES`).
- **Lightning Rod and Storm Drain** draw at priority 0 from anyone but their holder, the holder's own
  partner included, and absorb as before. They no longer refuse for reaching across the field; the census
  accepts a reaching handler only when it is a `RedirectTarget` handler and the entry declares `redirect`.
- **Helping Hand** is a volatile on the partner, a base power chain at order 10 that reads its `multiplier`
  (1.5 unless a spec says otherwise). It fails when the partner is not still to act this turn, which the turn
  now passes down as `pending` on the active move. A second Helping Hand onto a holder refuses, since the sim
  multiplies the boost again. A failed Helping Hand on a partner that has already moved leaves no trace in the
  end state, so only the succeeding case discriminates.
- `redirect.test.ts` compares fourteen turns against the sim. Lowering Follow Me's priority below Lightning
  Rod's, and inverting Helping Hand's still-to-act check, each failed it.
- Follow Me and Rage Powder sit in the registry as `awaits`: only their holder's own move sets them, which a
  starting state cannot say. Helping Hand's registry scenario starts from a 2.25 multiplier.

Next: Wide Guard, then the ally abilities (Friend Guard, Victory Star, Pastel Veil, Sap Sipper still refuse
with a seen partner).

## The type-immunity hit step landed (2026-10-29)

A damaging move into a type immunity used to refuse at the damage step. It now stops at the sim's
`hitStepTypeImmunity`: after `tryHit` (Protect, the absorbing abilities) and before accuracy, per target, in
`src/turn/immunity.ts`.

- **Ground reads grounding, everything else reads the chart.** As `runImmunity` does: Ground is stopped by a
  target that is not `grounded` (Flying, Levitate unless suppressed by Mold Breaker, Air Balloon; Gravity
  grounds), any other type by a zero in the chart. Status moves share the same check; most declare that they
  ignore immunity, and Thunder Wave into a Ground type stops exactly as before.
- **An immunity can be ignored.** The move's own `ignoreImmunity`, or the new `immunity` hook, consulted from
  the attacker's ability, item and conditions only. Scrappy and Mind's Eye declare it for Normal and Fighting
  moves, and `effectiveness` counts an ignored immunity as neutral instead of refusing. The census reads
  `ignoreImmunity` in `onModifyMove` and every `onNegateImmunity`, so a supported entry that ignores an
  immunity in the sim without declaring it here fails the sweep.
- **A single-target move into an immunity fails**, so High Jump Kick crashes; **a spread move drops the immune
  target** and hits the rest, so Earthquake passes over a Flying or Levitate ally.
- Everything that changes grounding beyond those (Smack Down, Ingrain, Magnet Rise, Telekinesis, Iron Ball,
  Roost) and everything that negates an immunity from the target's side (Ring Target, Foresight, Odor Sleuth,
  Miracle Eye) is unsupported, so `tryHit`'s consult refuses it before this step is reached.
- `immunity.test.ts` compares ten turns against the sim: Normal into a Ghost, Ground into a Flying type and into
  Levitate, Mold Breaker through Levitate, Scrappy and Mind's Eye into a Ghost, High Jump Kick's crash, and in
  doubles Earthquake over a Flying ally, under a Levitate foe, and a spread Normal move past a Ghost foe.
  Taking Mind's Eye's declaration away failed both its sim comparison and the census.
- Wonder Guard still refuses a move that is super effective on one type and meets an immunity on the other; that
  can now be answered, since whether the attacker ignores the immunity is modelled.

## Two Pokémon a side landed, for single-target moves (2026-10-29)

The first piece of real doubles: a doubles spec may now field two Pokémon a side (`active: [0, 1]`, one action
each), and the turn runs with all four seen. A side with one active still stands for a doubles side whose
partner is outside the projection, so the two shapes mix.

- **Targeting reads the declared target.** A move aimed at one Pokémon (`normal`, `adjacentFoe`, `any`) must name
  it when two foes are in front; `normal` and `any` may name the user's ally, never the user. A move aimed at an
  ally (`adjacentAlly`) takes the user's ally, and `adjacentAllyOrSelf` defaults to the user and falls back to it
  when the named ally has fainted. All in `src/turn/target.ts`.
- **A fainted target is handled as the sim's `getTarget` and `getMoveTargets` do:** a fainted foe turns the move
  to the one foe still standing; a fainted ally stays the target and the move fails. Turning to a foe drawn at
  random, or to one outside the projection, refuses.
- **The spread modifier counts targets** as the move starts: the standing seen foes (and the ally for
  `allAdjacent`), plus one for each side whose partner is outside the projection. A spread move left with one
  foe hits it whole. A spread move that would hit two seen Pokémon refuses; that is the next piece.
- **Protect asks whether anything still moves after it,** skipping a Pokémon that has fainted, since the sim
  cancels its action. It refuses only while a partner outside the projection might still move.
- **Pressure** counts every Pokémon a field-wide move reaches, and the foes still standing for `mustpressure`.
- **Bystanders are gated** (`src/turn/bystanders.ts`). With more than two Pokémon on the field, every ability,
  item and condition on a standing Pokémon must be in the tables, since one that is never attacker or target is
  never consulted, and an entry whose handlers reach past its holder declares `reaches` (`ally` or `field`) and
  refuses while there is someone to reach: Friend Guard, Victory Star, Pastel Veil and Sap Sipper with a seen
  ally, Lightning Rod and Storm Drain with anyone else on the field. A census test fails on any supported entry
  with an `onAlly`, `onAny` or `onFoe` handler that neither declares `reaches` nor is listed as kept to its holder.
- **The oracle builds a real 2v2** for a side with two actives, with no Shuckle partner there, and sends each
  Pokémon's target as the sim's location (`+n` a foe, `-n` its own side).
- `pairs.test.ts` compares eight turns against the sim: moves at different foes, at an ally, turned to the other
  foe, at a fainted ally, a spread move left with one foe, four Protects, a Protect with a move still to come, and
  Leftovers ordered across four. Counting the spread move's lone foe as a spread hit, and leaving a move on its
  fainted foe, were each perturbed and watched to fail.
- **Rock Slide makes the oracle slow.** Accuracy, flinch, crit and roll on top of a second damaging move went
  past 400,000 sim runs; keep a pair scenario to two damaging moves with few branches each.

Next, in order: spread moves hitting two seen Pokémon (one accuracy, crit and roll per target, applied
together), then Helping Hand, Follow Me and Rage Powder with Lightning Rod and Storm Drain's redirection, then
Wide Guard and the ally abilities.

## The weather-reading moves and Speed Boost landed (2026-10-29)

Next on the queue after the weather setters: the moves that read the weather, and Speed Boost.

- **`MODIFIES` in `src/turn/modify.ts`** stands in for a move's own `ModifyType` and `ModifyMove`. It is applied
  in `resolvedMoves`, which runs where the sim's `useMove` fires both: after the before-move step and the pp
  spend, against the weather at that moment. Everything downstream (accuracy, the type chart, STAB, the
  weather's damage modifier, Flash Fire and Water Absorb, Technician) reads the modified move, never the
  declared one. Priority still reads the declared move, as the sim's does.
- **Blizzard** cannot miss in hail or snow. **Hurricane** and **Thunder** cannot miss in rain and drop to 50%
  in sun, before accuracy and evasion stages. Thunder shares Hurricane's handler, so it came with it.
- **Weather Ball** turns Fire, Water, Rock or Ice and doubles to 100, so Technician boosts it only out of the
  weather.
- The sim reads each Pokémon's *effective* weather. Utility Umbrella, Cloud Nine, Air Lock and Mega Sol change
  it, and none is supported, so each refuses when it is consulted rather than being read past. A test pins the
  umbrella on both the user and the target.
- **Speed Boost** raises Speed by one at residual order 28.2 for a holder with turns active, through a new
  `boost` residue that runs the ordinary boost path (Contrary, Simple, the +6 cap). A boost with no move
  behind it is now expressible: the boost hooks take `Move | null`, as `blocksStatus` already did.
- A damaging move into a type immunity still refuses at the damage step (Tackle into a Ghost does too), so
  Weather Ball into a Ghost out of the weather refuses; in the sun it hits.
- `modify.test.ts` compares twenty-five turns against the sim. A Fire Weather Ball turned Water, Hurricane's
  sun accuracy, Blizzard's snow accuracy, Weather Ball's doubling and Speed Boost's stage were each perturbed
  and watched to fail.

## Fake Out, First Impression and Taunt landed, with turns active (2026-10-28)

The two most common doubles moves still refusing in the same matchup, and Taunt was also next on the singles
list. Both needed one piece of state the projector did not have: how long a Pokémon has been in.

- **`activeTurns` is on the vitals.** The spec defaults it to the battle's `turn`, which is right whenever
  nothing has switched, so setting `turn: 2` alone makes Fake Out fail. It counts the turn under way (a
  Pokémon's first turn out is 1, as in the sim once the turn starts), goes up as the turn ends for every
  active Pokémon still standing (the sim's `nextTurn`), and is refused on the bench or above `turn`.
- **Fake Out and First Impression** fail past the first turn out, through `TRIES` in `src/turn/try.ts`, ahead
  of the hit step as the sim's `Try` is. The sim reads `activeMoveActions`, not `activeTurns`; the two agree
  when a Pokémon has acted on every turn it has been in, which holds for everything this models (no Dancer,
  Instruct or Sky Drop). Under Champions both also cannot be *chosen* after the first turn
  (`unselectableByRule` in `rules.ts`), so a spec choosing one refuses and the end-of-turn snapshot shows
  the slot disabled.
- **Taunt** stops a status move at the before-move step (priority 5) and keeps one from being chosen. It
  lasts three turns, or four when its target has already moved this turn (`opens` on the condition, told
  whether the target is still to move). Oblivious blocks it and would cure it. Mental Herb still refuses a
  taunted holder.
- **"Could not have chosen" is now asked as the turn starts,** not as each Pokémon moves. Asked at the
  before-move step, a target taunted earlier in the same turn was refused rather than stopped.
- The oracle can now start a battle on a later turn (`turn` on the scenario), so a later-turn Fake Out is
  checked against the sim. Only Future Sight and Wish read the turn number, and neither is supported.
- `try.test.ts` and `volatile.test.ts` compare twelve turns against the sim, and `champions.test.ts` one more.
- Speed Boost needs only `activeTurns` now and is the obvious next entry; it was not added here (it landed
  2026-10-29, above).

## Drizzle, Drought and a mega's weather landed (2026-10-28)

For the same matchup, which runs Mega Charizard Y. Drizzle and Drought join Sand Stream and Snow Warning, and
all four now declare `startsWeather` instead of being held `unreviewed` for `start`.

- **Standing weather is what the spec says.** A Drought holder with no `weather` in the spec plays without
  sun, the state a weather overwritten since its entry would leave. The oracle cannot build that state,
  because the sim fires the ability as the battle starts, so the starting-mega case is checked in its own sun.
- **A mega's start sets its weather** through `started` in `src/turn/start.ts`: the weather must be one the
  tables support, an existing weather of the same kind is left alone (the sim's `setWeather` fails), any
  other is replaced, and the duration is the condition's own five turns.
- **Two megas bring weather in speed order,** so the slower one's weather stays. A tie between different
  weathers refuses. Neutralizing Gas ending and waking a weather setter refuses too: the sim wakes them in
  speed order, and `restarted` does not walk them that way.
- `champions.test.ts` compares six turns against the sim, among them a Chlorophyll Venusaur that moves first
  only because the mega's sun is up. Making Drought bring rain was perturbed and watched to fail.
- Nothing that answers a weather change is supported (Protosynthesis, Forecast, Flower Gift, Ice Face, the
  primal weathers, Cloud Nine, Air Lock), so a new weather cannot be missed by one of them silently.

## Berries, the choice lock and the duration items landed (2026-10-28)

The VGC staples for the same matchup: Leftovers, Focus Sash and Choice Scarf were already in and are now
also checked under Champions and in doubles; Sitrus Berry, the eighteen resist berries, Light Clay and the
choice lock are new.

- **Sitrus Berry is eaten at every point the sim fires `Update`,** not only between actions: after each hit
  of a move (after drain, secondaries and `DamagingHit`), after recoil (before Pickpocket and Life Orb, and
  even when the hit knocked out the last foe), after each action unless the battle is over, after the
  weather step of the residuals (gen 7 on, before Grassy Terrain heals), and after the residuals. Eating
  sets `lastItem`. `eatsWhen` and `eaten` on the item, `src/turn/update.ts`.
- **Resist berries** halve the hit inside the final-modifier chain (`weakens`), super-effective only except
  Chilan Berry, and are eaten in the same hit, so the second hit of a multi-hit move is not halved.
- **Unnerve** (`forbidsEating`, read off every standing foe by `edible`) stops both kinds. Its `start` and
  `end` stay unreviewed, so a Pokémon mega evolving out of Unnerve refuses. **Gluttony** is inert: only the
  berries eaten at a quarter read it, none of those is supported, and the census exempts it only while no
  supported item's sim code mentions it.
- **The choice lock is now state.** A choice item holder that gets past the before-move step gains
  `choicelock` naming the move, a lock rules out every other move (refused as "could not have chosen"), and
  a lock whose item was stolen during the turn is dropped as the turn ends. The oracle comparison now reads
  each active Pokémon's disabled move slots at the end of a turn, so a four-move Choice Scarf holder is
  checked slot by slot. The three choice items are no longer a known mismatch.
- **Light Clay, the weather rocks and Terrain Extender** set eight turns through `lengthens` on the setter's
  item. Choice Band, Choice Specs and Terrain Extender are not legal under Champions.
- Berries that do more than heal, Ripen, Cheek Pouch, Cud Chew, Harvest, Berserk, Anger Shell, Unburden,
  Symbiosis, Heal Block and the pinch berries all still refuse.

## A Champions VGC matchup's abilities, Protect, doubles and megas landed (2026-10-27)

Driven by one real matchup (Champions M-B, VGC, level 50): every ability on both teams, including the base
formes behind the megas, now answers or refuses for a stated reason.

- **New entries:** Shield Dust (`shieldsSecondary`, the target strips every secondary without `self`, Stench
  and King's Rock flinches included), Poison Touch (`sourceDamagingHit`, so `damagingHit` is now consulted
  across the engagement), Pickpocket and Magician (`stealsWhenHit`, `stealsOnHit`, in `src/turn/steal.ts`),
  Snow Warning (acts on entry, like Sand Stream), Frisk (inert: it only reveals), Moxie, Piercing Drill and
  Unseen Fist. An item guarded against removal (a mega stone, Z-crystal, plate, drive, memory, Booster
  Energy, Mail) refuses rather than being stolen.
- **Moxie was answering wrongly.** It sat in `NEUTRAL` with an inert claim its scenario never tested,
  because a team of one ends the battle before after-faint effects run. With a bench the sim gives +1
  Attack and this gave nothing. It is now `knocksOut`, in `src/turn/faint.ts`, run only when the battle
  carries on, as the sim's `AfterFaint` is.
- **The steal order:** recoil, then Pickpocket, then Life Orb and Shell Bell, then Magician. Pickpocket
  taking a Life Orb spares the thief its recoil; `interactions.test.ts` pins it.
- **When both sides answer a hit at the same point** (Poison Touch against Static), the sim orders them by
  speed. That refuses rather than guessing.
- **Protect and Detect** are hand-modelled in `src/turn/protect.ts`: +4, fails when nothing moves after it,
  the `stall` counter (1 in 3, then 1 in 9, to the data's `counterMax`), and `shields` on the `protect`
  volatile. `piercesProtect` answers `whole` (gen 9 Unseen Fist) or `quarter` (Piercing Drill, and Unseen
  Fist under Champions), the quarter applied after every other final modifier. The rest of the protect
  family still refuses.
- **Doubles, two Pokémon at a time:** see `SCOPE.md`. The oracle builds a real doubles battle, giving each
  side a partner that uses Protect and leaving the partners out of the snapshot; a spread move still counts
  them as targets, since the sim decides `spreadHit` before Protect is checked.
- **Champions rules and mega evolution:** see `SCOPE.md`.

Gluttony and Unnerve waited on berries, and landed with them on 2026-10-28.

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

## The boost guards landed

Measured 2026-09-26. The nine abilities and one item that only refused because nothing modelled them —
White Smoke, Full Metal Body, Hyper Cutter, Big Pecks, Keen Eye, Illuminate, Mind's Eye, Contrary, Simple
and Clear Amulet — now answer, each with a registry scenario and the interactions a single scenario cannot
reach compared separately in `boosts.test.ts` and `accuracy.test.ts`. The suite went from 858 tests to 901.

**Two of them needed a hook, not a row.** Contrary and Simple rewrite the stages before anything else sees
them, which is the sim's order — `ChangeBoost`, then the cap, then `TryBoost` — so `changesBoost` runs ahead
of the cap. That order is visible: Contrary behind Mist turns Growl into a raise Mist does not stop, and at
+6 the inverted drop caps to nothing rather than falling to +5. Keen Eye, Illuminate and Mind's Eye also set
`ignoreEvasion` on every move their holder uses, which is **not** Unaware's `ignoresBoosts` — that one also
drops the target's defensive boosts from the damage formula — so it got its own `ignoresEvasion`, read only
from the attacker.

**Mind's Eye answers half of what it does.** Its other half lets Normal and Fighting moves hit a Ghost, and
that still refuses through the type-chart-zero clause in `effectiveness`, exactly as Scrappy does. Both
become answerable together once an immunity can be ignored rather than only refused. *Both answer as of
2026-10-29, through the `immunity` hook; see the type immunity section.*

## Added flinches and the status orbs landed

2026-09-27. King's Rock, Razor Fang and Stench now answer, and so do Flame Orb and Toxic Orb.

**An added secondary is worked out against what the move carries by then.** `addsSecondary` is read from
the attacker's `status` entries, after Sheer Force's suppression has emptied the move's own secondaries.
That is the sim's `onModifyMove` order (Sheer Force at 0, the adders at −1), so Sheer Force with King's Rock
on Flamethrower still flinches 10% of the time, and an adder skips a move that already flinches. A move left
carrying two secondaries (King's Rock on an ordinary Flamethrower) refuses, as any move with two does.

**Safeguard was wider than the sim.** It blocked every status, where the sim's `onSetStatus` only blocks
when `target !== source`. Nothing could show that until something inflicted a status on its own holder. It
now reads `selfDirected`, and a Flame Orb burns its holder through its own side's Safeguard. The orbs come
from a new `status` residue, which consults the same blockers a move's status meets (type, ability, Misty
Terrain) with no move behind it. So `blocksStatus` now takes `Move | null`.

`items.test.ts` gained nine comparisons, among them Toxic Orb under Poison Heal (the orb acts at residual
order 28, after the poison step at 9) and the Sheer Force case. Reverting either ordering (Safeguard's
self check, or Sheer Force emptying the added flinch too) was perturbed and watched to fail.

## The consumable on-hit items landed, and Shell Bell

2026-09-27. Weakness Policy, which had been held `unreviewed` for `damagingHit`, now answers, and so do Absorb
Bulb, Cell Battery, Luminous Moss and Snowball. `useItem` is a new `Retort`, and it follows the sim's
`useItem()`: a fainted holder uses nothing, the item's own `boosts` (read from the data, not named in code)
apply to the holder as self-inflicted, so Contrary reverses them, and the item is used up even when every boost
is already capped. Weakness Policy reads the hit's effectiveness through `matchup`, which is now shared with
Wonder Guard. Shell Bell heals an eighth of the damage the move dealt, through a new `restores` in the `self`
group that runs after the backlash tolls, so Sheer Force suppresses it along with Life Orb.

`items.test.ts` compares eleven whole turns against the sim, including a Weakness Policy used on the first of
Double Kick's two hits and not the second, and one on a holder the hit knocks out, which keeps its item.
Dropping the fainted-holder check was perturbed and watched to fail. Throat Spray waits, because it also fires
after a successful *status* sound move and the status path never consults `self`.

**A checkpoint found a test the targeted runs skipped.** `variant.test.ts` asserts that every move on
`MODELLED_HANDLERS` has its handler read somewhere else. The variable-power batch added moves justified by
`POWERS` and by a Dynamax-only `onTryHit`, which that assertion did not know. It now checks both against the
handler source. It is the cost of targeted runs between checkpoints, and the full run caught it before
review.

## Variable base power landed

2026-09-27. Twenty-seven moves that work out their own base power now answer: Acrobatics, Hex, Infernal
Parade, Stored Power, Power Trip, Eruption, Water Spout, Dragon Energy, Flail, Reversal, Crush Grip, Hard
Press, Gyro Ball, Electro Ball, Low Kick, Grass Knot, Heavy Slam, Heat Crash, Rising Voltage, Facade,
Venoshock, Barb Barrage, Brine, Psyblade, Grav Apple, Collision Course and Electro Drift. On the Mew into
Blastoise probe the answered count is now 387 of 685, 308 of them damaging.

**The sim has two shapes, and `turn/power.ts` keeps them apart.** A `basePowerCallback` *replaces* the base
power, which the sim then floors with a minimum of 1: the HP, boost, speed and weight formulas. A move's own
`onBasePower` *joins the chain* at priority 0, ahead of the entries in that tier: Facade, Venoshock, Brine,
Psyblade, Grav Apple, and Collision Course's 5461/4096 on a super-effective hit. So a callback's result is
what Technician reads. Facade also skips the burn halving from gen 6. Gyro Ball and Electro Ball read
`statSpeed`, which `actionSpeed` now wraps: the sim's `getStat('spe')`, with boosts and speed modifiers but
without Trick Room's reversal or the 13-bit truncation. The weight moves' own handler only fails against a
Dynamax target, and a `dynamax` volatile refuses on its own, so they joined `MODELLED_HANDLERS` along with
the `onBasePower` moves. A weight modifier (Heavy Metal, Float Stone, Autotomize) is unsupported and refuses
wherever it is consulted.

`power.test.ts` compares 38 whole turns against the sim, and a Flail tier, Gyro Ball's +1 and Facade's burn
exemption were each perturbed and watched to fail. Punishment and Wring Out are not in gen 9, so they are left
refused rather than written without an oracle.

**`scripted.test.ts` changed shape.** It used to assert that the moves answering in its sweep were exactly
`MODELLED_HANDLERS`. Grav Apple broke that: its Defense drop meets the sweep's Own Tempo Slowbro, whose
`boost` reservation refuses it. Two properties replace the equality: nothing outside `MODELLED_HANDLERS`
answers, and a modelled move is never refused for its stripped handler. Taking Brine off the list while its
formula stayed live failed the first of them.

**A terastallised attacker's weak moves are raised to 60 (2026-12-28).** The sim does this for a move of the Tera
type below 60 that has no priority and no hit count. It used to refuse here because the oracle could not set one up. A
damaging move from a Stellar attacker still refuses in a turn, and a strike answers it.

Still refused: the moves that read the turn's history (Assurance, Avalanche, Revenge, Payback, Bolt Beak,
Fishious Rend, Stomping Tantrum, Temper Flare, Lash Out, Rage Fist, Last Respects), the ones that read
consecutive use (Echoed Voice, Fury Cutter, Rollout, Ice Ball, Round), the pledges and fusions, Beat Up, Spit
Up, Trump Card, happiness (Return, Frustration), Tera Blast, Knock Off (it removes the item), Smelling Salts
and Wake-Up Slap (they cure), Expanding Force (it retargets), Triple Kick and Triple Axel (per-hit accuracy),
and the charge moves.

## Ability suppression landed, as an active move on the state

2026-09-27. Mold Breaker, Teravolt, Turboblaze and Mycelium Might now answer, and so do Sunsteel Strike and
Moongeist Beam, which used to refuse whenever the target's ability declared a hook. Photon Geyser still
refuses, for its stripped category switch.

**The mechanism mirrors the sim's `activeMove`.** `BattleState` carries an optional `active: {user,
ignoresAbility}`. `used` sets it before a move runs and clears it from every execution the move produces.
While it is set, `consultedIn` and `consultedBy` skip the ability site of any Pokemon other than the user
whose ability is `breakable` in the data (the user's own ability is suppressed too, before gen 8), and
Levitate's grounding check respects the same rule. Nothing threads a flag through call sites: every
consultation made during the move sees it, including ones added later. `ignoresAbility` is the move's own
`ignoreAbility` or any `breaks` entry the user carries. `breaks` is a new hook, and the census signature is
`onModifyMove` reading `ignoreAbility`. The field is keyed in the identity classification, and the
mapped-type check refused to compile until `ResolvedBattle` classified it too.

**A breakable ability the target does not support no longer refuses under suppression.** Its site is
skipped before it is looked up, which is what the sim does with it too.

**The window a leak would corrupt is narrow, and a test pins it.** The next mover overwrites `active`, and
the end-of-turn result is rebuilt without it, so a move that failed to clear it would only be wrong for the
residuals after the last move. With the clearing removed, the direct check fails, and so does a whole turn
where a slower Mold Breaker user moves last and a Dry Skin target should then heal in the rain. Every other
comparison still passed without the clearing, which is why that case exists.

A status that gets through a broken immunity (Mold Breaker Thunder Wave into Limber) is cured by Limber's
`onUpdate` once the move ends, so the `update` step refuses it, as it refuses any holder of a status its own
ability cures. Mycelium Might also carries its half of fractional priority: −0.1 for status moves, at the
same handler order as Quick Draw. `suppress.test.ts` compares ten whole turns against the sim.

## The weather and end-of-turn abilities landed

2026-09-27. Ice Body, Rain Dish, Dry Skin, Solar Power, Poison Heal and Hydration now answer. Three small
mechanisms carry them:

- **`weathered`**, for the sim's per-Pokemon `Weather` event. Each weather's upkeep already ran at every
  place in speed order; after the weather's own handler (sandstorm and hail chip), the entries at that
  Pokemon are consulted, which is the sim's order (weather before ability by sub-order). Ice Body also
  declines hail chip, and Dry Skin and Solar Power take an eighth in the sun.
- **`convertsResidual`**, for Poison Heal, which turns poison's damage into a heal of an eighth. Toxic's
  stage is recorded before the damage step, so it still climbs, as in the sim.
- **`cure` as a residue**, for Hydration in the rain, plus **`foeBasePower`** for Dry Skin's 1.25x on a Fire
  move aimed at it. That is the base-power chain read from the target's side, a slot `basePowerOf` had
  never consulted.

The census gained `onWeather` as a `residual` signature. It flagged nothing already in the tables.
`weathered.test.ts` compares fourteen whole turns against the sim. Among them are Dry Skin fainting to the sun
before its Leftovers can heal it, and Poison Heal under bad poison. A heal fraction, Dry Skin's Fire
modifier and Solar Power's chip were each perturbed and watched to fail. The suite stands at 1322 tests.

*The first registry scenarios for Ice Body, Rain Dish and Poison Heal proved nothing.* A 100 HP Blissey is
knocked out by the scenario's Tackle, so the end of the turn never came, and "matches the sim" passed
trivially. The differential sweep's "changes the projection" check caught it. The scenarios now start at
400 HP.

Left in the `residual` group: Speed Boost (the sim skips a Pokemon with no `activeTurns`, which the state
did not track; it landed 2026-10-29 once it did), Shed Skin and Moody (residuals would have to branch), Bad Dreams
(a residual on the holder that damages the foe), and the berry and forme-change ones.

## The on-hit abilities landed, and `DamagingHit` moved

2026-09-27. `damagingHit` now returns a delta, a `Retort`: a hurt to the attacker (Rough Skin, Rocky Helmet,
Aftermath, as before), a boost to the holder, a boost to the attacker, a set of chance-weighted statuses on
the attacker, or a cure of the holder's own status. Thirteen abilities answer through it:

- *the holder's stats*: Justified, Stamina, Weak Armor, Water Compaction, Steam Engine, and Thermal
  Exchange, which is also a burn immunity;
- *the attacker's Speed*: Gooey, Tangling Hair, Cotton Down;
- *a status on the attacker*: Static and Flame Body, which were held `unreviewed` until now, plus Poison
  Point and Effect Spore. Effect Spore splits its 30% as 11 sleep, 10 paralysis and 9 poison, and does
  nothing to a Grass attacker.

The `frz` status answers too: a damaging Fire hit (except Polar Flare) thaws its target, so a frozen target
no longer refuses every hit.

**The step moved.** `DamagingHit` now runs after self-drops and secondaries, as in the sim, and it branches.
A hurt, a foe drop or a status skips an attacker that has already fainted. A boost to the holder does not:
Justified still raises Attack after a Rocky Helmet has knocked the attacker out. `punish.test.ts` compares
nineteen whole turns against the sim, covering the blockers on the attacker's side (Safeguard, Mist, Clear
Body, Defiant, type immunities, an existing status) and the order-dependent cases. `FINDINGS.md` has the
order correction, and a separate wrong answer the whole-turn comparisons found: the other side kept moving
after the battle had ended. The suite stands at 1296 tests.

Rattled stays out: its Intimidate half would be held `unreviewed` for `boost`, and that reservation refuses
its own Speed raise. Still in the group: Cute Charm (infatuation), Cursed Body (disable), Perish Body, Mummy,
Lingering Aroma and Wandering Spirit (ability changes), Innards Out, Sand Spit and Seed Sower (weather and
terrain), Toxic Debris (a hazard layer), Wind Power and Electromorphosis (Charge), Illusion, Gulp Missile, and
Toxic Chain and Poison Touch, which act from the attacker's side.

## The status immunities landed, and an `update` step with them

2026-09-27. Vital Spirit, Water Veil, Magma Armor, Pastel Veil, Leaf Guard and Purifying Salt now answer.
The first four are Insomnia, Limber and Immunity again for another status. Leaf Guard blocks every status
under sun. Purifying Salt blocks every status and also halves a Ghost move's attacking stat, on the same
handler priorities as Thick Fat. `update.test.ts` compares their other halves against the sim. The suite
stands at 1258 tests.

**Opening them found a census blind spot.** Each pairs its block with an `onUpdate` that cures a status
the holder already has. No census signature named `onUpdate`, and adding one found two silent wrong answers:
Sitrus Berry and Mental Herb, both marked inert. `FINDINGS.md` has the account. The new `update` hook is
consulted from each active Pokemon at the start of the turn and after every action. An entry declares what
it `cures`, and a Pokemon holding something its own entries cure is refused, because the oracle cannot build
that state to check the cure against. **Sitrus Berry now refuses outright**, held `unreviewed: ['update']`
until berries are modelled. Mental Herb refuses only while its holder carries one of the six volatiles it
clears.

Still out of the `status` group: Thermal Exchange (it also raises Attack when hit by Fire, which
`damagingHit` cannot return), Comatose (it counts as asleep for other moves' checks), Shields Down (a forme
change), Stench (it adds a secondary to the move), and Poison Puppeteer (Pecharunt only, and it confuses
after poisoning).

## The move-stopping abilities landed

2026-09-27. Fourteen abilities that stop a move before it lands now answer. The absorbers are Water Absorb,
Volt Absorb and Earth Eater (a quarter heal), Motor Drive, Lightning Rod, Storm Drain, Sap Sipper and
Well-Baked Body (a boost), and Flash Fire (a volatile). The plain blockers are Bulletproof, Soundproof, Good as
Gold and Wonder Guard, plus Telepathy, which only turns an ally away and is inert in singles. Water Absorb,
Volt Absorb and Flash Fire had been held `unreviewed` for every hook since they were found taking damage from
their own immunity. Those reservations are gone.

**`TryHit` is its own step now, and it runs before the type chart.** `tryHit` in `turn/tryhit.ts` consults the
target and the field for `blocksMove` and then for the new `absorbs`, and it runs ahead of type immunity,
powder, Prankster's Dark check and accuracy on every path aimed at another Pokemon. That is the sim's
`hitStepTryHitEvent` order. It used to sit inside `lands`, after the status path's type and powder checks, and
that order was invisible while nothing at that step changed state. With an absorber it is visible: Thunder Wave
into a Ground-type Volt Absorb heals, Spore into a Grass-type Sap Sipper boosts, and a Prankster Thunder Wave
into a Dark-type Volt Absorb heals. `FINDINGS.md` has the account. `absorbs` returns a delta (a heal, a boost
table or a volatile), and `tryHit` applies it, reusing residual heal rounding and `shifted`. Psychic Terrain
now checks `acrossSides` in its own handler rather than relying on the step to do it. That is what lets
Soundproof and the other ability blockers behave correctly towards an ally once doubles exists.

**Flash Fire brought a condition with it.** The `flashfire` volatile boosts its holder's Fire moves by 1.5x
only while the holder still has the ability, as the sim's condition checks. The census could not place it:
the ability adds it inside `onTryHit` rather than through a declared field, so `sitesOf` now also reads
`addVolatile('…')` calls out of ability handler source.

**Wonder Guard refuses exactly one case.** It stops a damaging move unless the move is super effective. When a
move is super effective on one type but meets an immunity on the other, the answer depends on whether the
attacker ignores that immunity (Scrappy, Mind's Eye), which nothing here models yet, so it refuses. Every other
immune pairing is stopped either way. A Normal move into a Wonder Guard Ghost used to refuse through the
type-chart-zero clause, and now answers.

`tryhit.test.ts` compares seventeen whole turns against the sim, and each ordering claim above was perturbed
and watched to fail. The suite stands at 1228 tests. Two neighbours stay out: Dry Skin also needs a foe-side base-power hook and a weather
residual, and Wind Rider also answers Tailwind starting on its side.

## Flinch and confusion secondaries landed

2026-09-27. A secondary may now set `volatileStatus` when it is `flinch` or `confusion` — 25 flinch moves and
7 confusion moves in the dex, less the ones that refuse for another reason (the fang moves and Triple Arrows
carry two secondaries; Fake Out, Upper Hand, Snore and Sky Attack carry stripped handlers). Heal Block, Salt
Cure, Sparkling Aria and Syrup Bomb still refuse. A volatile is one more arm of the secondary branch, built
from the condition's own `duration` plus `openingStates`, so confusion branches over its four lengths.

**The census could not see what blocks a volatile.** Showdown's `onTryAddVolatile` was in no signature, so
Inner Focus — supported, and the only supported flinch blocker — would have let every flinch through with the
census green. The signature is added; it flagged exactly Inner Focus and Own Tempo, and `blocksVolatile`
closes both, with Misty Terrain and Safeguard declaring their confusion halves. The yawn halves of Insomnia and
Electric Terrain are not declared: nothing sets yawn, and the census will not see the gap because both already
declare `status` — declare them when Yawn lands. Vital Spirit, Leaf Guard and Purifying Salt joined that list
on 2026-09-27.

`secondary.test.ts` compares fourteen whole turns against the sim. *Confusion scenarios are expensive for the
oracle when the confused target acts afterwards* — its self-hit and its own move each carry damage rolls, and
seven such cases took about fifteen minutes. All but one have the target move first with Splash, which still
settles the volatile's state and every blocker.

## Primary status moves landed, and a hole Prankster opened

Measured 2026-09-27 with the same Mew-into-Blastoise probe, both holding Natural Cure (Mew's own ability is
Synchronize, which refuses every status hook and hides the answer). **327 moves to 338**, all eleven of them
status moves: Thunder Wave, Will-O-Wisp, Toxic, Spore, Sleep Powder, Stun Spore, Poison Powder, Hypnosis,
Sing, Glare and Poison Gas. *The 330 this table used to open with was stale* — measured at the last commit
before this work, the same probe answers 327, because the R1 fixes moved moves in both directions after it
was counted.

`inflictMove` in `execute.ts` is the whole path, and it reuses what the secondaries already had —
`takesStatus`, `statusStates`, `afflicted` — so every blocker a secondary respects, a status move respects:
the type immunities, Limber and Insomnia, Safeguard, Misty Terrain, Electric Terrain on sleep. Two steps
are new, both ahead of accuracy as in the sim: a status move that does not ignore the type chart — Thunder
Wave is the only one — fails against a type that takes nothing from it, and a powder move fails against a
Grass type. The `powder` key is stripped from `@pkmn/dex` like `prankster`, and sits in the same table.
Insomnia's registry entry, which waited on something that could put a target to sleep, is settled by Spore.
`inflict.test.ts` compares twenty-three of them against the sim. The suite went from 1115 tests to 1153.

**Before opening the path, it found a silent wrong answer from the day before.** Psychic Terrain was held
`unreviewed: ['hit']`, a refusal only the damaging path ever reached; Prankster gave status moves priority,
so a Prankster Growl under Psychic Terrain dropped a stat the sim protects. `FINDINGS.md` has the account.
It is closed with `blocksMove`, the sim's `TryHit` step, consulted from the target and the field for every
move aimed across sides, with the move's computed priority — and Psychic Terrain's old over-refusal of
every damaging move under it went with the reservation.

**One new over-refusal, recorded rather than hidden.** Consulting `hit` for status moves means an Air
Balloon holder, reserved for `hit` because a damaging move pops it, now refuses a Growl or a Thunder Wave it
would have taken. Safe, and closed when Air Balloon is modelled.

## Priority landed, fractional priority with it

Measured 2026-09-26. Gale Wings, Triage, Prankster, Stall and Quick Draw now answer, and so does Quick Claw;
Mycelium Might is the one priority ability left, for a reason below. The suite went from 901 tests to 934.

**Prankster needed a step, not a row.** A status move it raises is turned away by a Dark foe, and the sim
decides that in `hitStepTryImmunity`, before accuracy is rolled. `turnsAway` is that step — read only from the
attacker, checked at the top of `lands` — so a turned-away Screech has one outcome rather than an accuracy
branch. The Dark half of it is the type chart's `prankster` key, which `@pkmn/dex` strips like the status
immunities; it sits in the same table in `mechanics/status.ts`, and `status.test.ts` re-derives it from the
sim's chart.

**Fractional priority replaces, it does not add.** The sim runs each handler over the running value — Stall
first, Quick Draw next, Quick Claw last — and each one that fires *replaces* it. Quick Claw's `priority <= 0`
reads that running value rather than the move's priority, which is what stops it rolling behind a Quick Draw
that already fired. `fractionalOrder` carries the sim's handler order and `ranks` is now a distribution,
because a side's place in its bracket can be a 3-in-10 or 1-in-5 roll.

**The first fractional scenarios passed while testing nothing.** Both sides survived a Tackle, so the final
state was the same whichever moved first, and a Quick Draw chance changed from 3/10 to 1/4 still matched the
sim. Putting both sides at 1 HP, so that whoever moves first wins, made the same perturbation fail — and the
Stall-under-Quick-Claw case is the only one that notices if the handler order is wrong. It is the Multiscale
lesson again: an ordering scenario has to make the order matter to the state.

**Mycelium Might waits on ability suppression.** Its status moves ignore the target's ability, which is the
same mechanism as Mold Breaker, Teravolt and Turboblaze, and should be built once for all four. Quick Claw
already declines to roll for a Mycelium Might holder's status move, as the sim does, though nothing can
reach that clause until Mycelium Might is supported. *Built once for all four on 2026-09-27; see ability
suppression above.*

## The plain damage multipliers landed

Measured 2026-09-26. Twenty-seven abilities that are nothing but a chained modifier on one step of the damage
formula now answer: the flag and type base-power boosts (Mega Launcher, Strong Jaw, Sharpness, Tough Claws,
Reckless, Punk Rock, Flare Boost, Toxic Boost, Sand Force), the attacking-stat ones (Rocky Payload,
Steelworker, Dragon's Maw, Transistor, Pure Power, Defeatist), the defending-stat ones (Fur Coat, Marvel
Scale, Grass Pelt), and the final-damage ones (Tinted Lens, Sniper, Neuroforce, Filter, Solid Rock, Prism
Armor, Shadow Shield, Fluffy, Ice Scales). No engine change; each `damageOrder` is the sim's handler priority
for that event. The suite went from 934 tests to 1016.

`damage.test.ts` carries the cases a single registry scenario cannot: each entry where it should do nothing
(Tinted Lens on a neutral hit, Fur Coat against a special move, Marvel Scale with no status), both halves of
Fluffy and Punk Rock, and pairings with Life Orb and Expert Belt so a final-damage modifier is chained against
another one.

**The 35 damage abilities left are not table rows**, and they group by what they wait on:

- *the move changes type* — Aerilate, Pixilate, Refrigerate, Galvanize, Dragonize, Normalize. The type has to
  change before STAB and effectiveness read it.
- *a modifier on the foe's stat* — Sword, Beads, Tablets and Vessel of Ruin, and the two auras. Field-wide
  handlers with their own consultation shape.
- *an ally* — Battery, Power Spot, Plus, Minus, Flower Gift, Steely Spirit. Doubles.
- *something in the turn's history* — Analytic (moved last), Stakeout (target switched in), Supreme Overlord
  (fainted allies), Rivalry (gender, which the spec does not carry).
- *a second mechanism* — Solar Power and Dry Skin (weather upkeep), Heatproof (a halved burn), Purifying
  Salt (a status immunity), Gorilla Tactics (a choice lock), and the entry-weather pair Orichalcum Pulse and
  Hadron Engine.

## The multiplier items landed

Measured 2026-09-27. Forty-three items that are one chained base-power or stat modifier now answer: the
eighteen type boosters, the seventeen plates, Soul Dew and the Adamant, Lustrous and Griseous Orbs, Muscle
Band, Wise Glasses, Light Ball, and Lagging Tail on the fractional-priority hook Stall already uses. The
suite went from 1016 tests to 1115.

**A plate reads its type off the data; a type booster cannot.** `onPlate` survives in `@pkmn/data`, so the
plates carry no type in code and their scenarios are generated from the dex. The type boosters' types live
only in the handler the data layer strips, so `items.ts` names them, in the same spirit as the stripped
immunity table, and each one has its own registry scenario against the sim. The species-locked items gate on
the species number, as the sim does, so every forme of the holder qualifies. The boosted types are the move's
type, named in code as the sim names them, so Tera or a type change on the holder does not move them.

**Soul Dew is two items.** Before gen 7 it is 1.5x Special Attack and Special Defense on Latias and Latios,
with no type boost; from gen 7 it is the 1.2x Psychic and Dragon boost. `souldew.test.ts` checks both against
the gen 6, 7 and 9 sims. Gen 5 is not checked — the projector does not yet match the gen 5 sim on plain
damage, with or without the item.

**Six forme-forcing items wait.** Adamant Crystal, Lustrous Globe and Griseous Core and the three Ogerpon masks
declare a `forcedForme`, and a holder in the wrong forme is a question the spec layer has not been asked yet.
Arceus holding a plate is not one of them — the sim leaves its forme alone, and `damage.test.ts` pins that.
Judgment, which would read the plate's type, is already refused as a move whose handler is stripped.

Still unsupported among the L1 items: Punching Glove (it also removes contact), Zoom Lens (it reads whether the
target has already moved), Iron Ball (it also grounds), and the resist berries, which are consumed.

## The ability-ignored rule landed

2026-10-08. Neutralizing Gas, the `gastroacid` volatile and Ability Shield now answer. One derived check,
`ignoringAbility` in `scope.ts`, follows the sim's `Pokemon.ignoringAbility()` in its order: a `cantsuppress`
ability is never ignored, Gastro Acid ignores any other, Ability Shield or holding the gas yourself keeps it, and
otherwise any active gas holder not doused with acid ignores it. It is read everywhere the projector reads an
ability: the consultation lookup, `hasAbility`, Levitate's grounding, the Guts check in the burn modifier, and
residual gathering. No transient field carries it, because the state already says who holds the gas. Ability
Shield also stops Mold Breaker, through `suppressed`, as the sim's `suppressingAbility` does.

**The gas ends when its holder faints, and that half is where the work went.** The sim does not process a
faint until the hit loop finishes, so a holder knocked to 0 HP keeps gassing for the rest of that hit, and
has stopped by the time recoil and Life Orb run. `ActiveMove.standing` records who was up when the hits began,
and a gas holder in it still counts at 0 HP until the hits end. `FINDINGS.md` has the full account, including
Sheer Force, which the sim settles before the gas ends.

**Waking an ability is a new hook, `start`.** When the gas ends, the sim restarts every ability it held with
a `Start` event. `start` is consulted only there, at the three places the sim processes faints: when the hits
end, after each action, and after each residual handler. Its census signature is an `onStart` that does more
than write a log line, and among supported entries it flagged exactly Sand Stream, Intimidate and Pastel Veil.
They are `unreviewed: ['start']`, so a turn that wakes one refuses. Two other wakes refuse. One is an ability
that declares a residual, woken partway through the residuals, since the sim gathered the order while the gas
was still out. The other is Sheer Force woken partway through a move.

**The census now skips an entry at a site its hook is never consulted from.** On a condition, `onStart` means
something else entirely (confusion rolls its length there), and `start` is consulted only from abilities.

`npm run todo` now lists 55 unsupported abilities under `start`, and 35 of them moved out of the "no handler"
column to get there. That is accurate, since each would refuse the moment a gas ended beside it, but most of
them still wait on switching rather than on `start`.

`neutralize.test.ts` compares ten whole turns against the sim and pins three refusals. Each mechanism was
perturbed and watched to fail. Without the `standing` window, the Contrary Close Combat case fails. With a gas
that never ends, the Rock Head, Magic Guard and Life Orb self-knockout cases fail. Without the shield check,
the Mold Breaker case fails, and reading Guts directly fails the `neutralizinggas` and `gastroacid` registry
scenarios. The Gastro Acid move landed the same day, below. Every move that replaces an ability still refuses.

## Volatile status moves landed, Gastro Acid with them

2026-10-08. A status move whose only effect is a volatile now answers when the volatile is one the projector
knows how to open: Confuse Ray, Supersonic and Sweet Kiss (confusion, branched over its length as the
secondaries already are), Focus Energy, and Gastro Acid. The path mirrors the primary-status one: `TryHit`,
accuracy, then `takesVolatile`, which already carried Own Tempo, Misty Terrain and Safeguard for the
secondaries. Every other volatile refuses by name. Taunt, the obvious next one, opens with a length that
depends on whether its target has moved yet.

**Gastro Acid is the first stripped handler modelled by its own table.** Its `onTryHit` fails against a
`cantsuppress` ability or an Ability Shield, and `OWN_TRY_HIT` in `tryhit.ts` carries that, checked ahead of the
target's own `TryHit` handlers as the sim runs the move's first. Its condition then sends the old ability an
`End` event. That is the new `end` hook, consulted only there. It is the one hook consulted even from an ability
the gas or Mold Breaker is ignoring, because the sim exempts `End` from both. Flash Fire, whose end clears its
volatile, and Neutralizing Gas, whose end wakes everything else, are `unreviewed: ['end']`.

**The census now ignores a handler that only writes to the log.** That replaced a regex on `start`, and it
retired the Own Tempo exemption, which had been held only while every confusing move refused: its `onHit` is a
guarded log line. `onlyLogs` strips the header, every `this.add(...)` and every `if (...) {` guard, and
calls the handler logging-only if nothing is left. `census.test.ts` pins it both ways.

The coverage probe's Mew refused all five at first, because its default ability is Synchronize, which was
`unreviewed: ['status']`, and every volatile move consults it. Synchronize is reviewed now, below.

`volatile.test.ts` compares twelve whole turns against the sim and pins three refusals. Skipping the Gastro
Acid `TryHit` fails the Ability Shield case. Skipping `takesVolatile` fails the already-confused, Own Tempo,
Misty Terrain and Safeguard cases.

## Synchronize landed, and the probe moved with it

2026-10-09. Synchronize hands burn, paralysis and poison back to whoever caused them, through a new
`reflectsStatus` in the `status` group. The reflection happens inside `afflicted`, which now takes the status's
source, so a primary status move, a secondary and a contact ability like Static all reach it. A residual has no
other source and passes none. The reflected status goes through `takesStatus` with no move. That matches the
sim, which passes a stand-in effect, so type immunity, Safeguard, Misty Terrain and the immunity abilities all
still stop it. Sleep and freeze are not handed back, and neither is a reflection of a reflection, since the
first holder already has the status.

The coverage probe answers **393 of 685** moves, up from 376 on the same Mew before the review. All seventeen
are status moves that had been refused only because they consulted the attacker's own Synchronize.
`synchronize.test.ts` compares nine whole turns against the sim. Turning the reflection off fails the six that
hand a status back, and skipping `takesStatus` on the way back fails the Fire-type, Safeguard and Limber cases.

**The generator now leaves out any ability or item with an `unreviewed` hook**, as it already did for
conditions. Until this week no settled ability carried one. Own Tempo's scenario stopped being inert once
Confuse Ray could reach it, the generator drew it into a battle that moved its holder's stats, and its `boost`
refusal failed the whole suite at collection. Own Tempo, Flash Fire, Neutralizing Gas and Pastel Veil are out of the pool until
their remaining hooks are reviewed. Each keeps its registry scenario and its own tests.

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
would corrupt, which for Protean is every hook. The three absorbers answer as of 2026-09-27 — see the
move-stopping abilities above.

*Psychic Terrain over-refused* every damaging move under it, when it is only wrong for priority moves.
That was closed 2026-09-27 with the priority check — see the status-move section.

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
consume or lock. *The lock landed 2026-10-28, and the three are exact now.*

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

**2. A primary status move — done 2026-09-27**, eleven of the twelve; see the section above. Toxic Thread
is the twelfth and still refuses, because it moves a stat as well.

**1. is done too** — flinch and confusion secondaries landed 2026-09-27; see the section above. Everything
else on the move list is either one formula at a time or a subsystem.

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
Opportunist, Rattled and Ripen. The first nine have landed — see above — and the 230 already excludes them.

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
Clear Amulet was the L1 one and has landed; the other three consume or force a switch and belong with the 58.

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

- **Volatiles with their own behaviour** — Leech Seed, Yawn, Salt Cure, Encore, Torment,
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
   The boost guards, the priority abilities and the plain damage multipliers landed 2026-09-26, and the
   move-stopping abilities, the status immunities, the on-hit abilities, the weather abilities and ability
   suppression 2026-09-27; `npm run todo` groups what is left by hook, which is the order to
   work in.
2. ~~Primary status moves~~ — landed 2026-09-27.
3. ~~Volatile secondaries~~ — flinch and confusion landed 2026-09-27.
4. ~~Variable base power~~ — the state-derived formulas landed 2026-09-27; what is left reads history.
5. ~~An "ability ignored" rule~~ — landed 2026-10-08, see the section above. The gas ending answers rather
   than refusing wholesale, except where a woken ability does something unmodelled.
6. ~~The moves that replace an ability~~ — landed 2026-10-29 with Doodle, Receiver and Power of Alchemy; see
   the section at the top. The state already held an ability apart from the set's; the oracle adapter's
   refusal only bites a battle that starts from a changed ability, which no spec can describe.
7. ~~Synchronize~~ — landed 2026-10-09. **Taunt** is next: the commonest volatile move left, and its length
   reads whether the target has moved this turn.
8. ~~Carry PP across a multi-turn line~~ — landed 2026-10-29 as `nextTurn` and `projectLine`, see
   `SCOPE.md`. A move with no PP is now refused when it is chosen, not partway through the turn.
   **Struggle** is what is left: a line that runs every move dry still stops rather than ending.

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
time: Psyshock, Psystrike, Secret Sword and Foul Play. Sunsteel Strike and Moongeist Beam answer as of
2026-09-27, with ability suppression.
