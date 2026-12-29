import type {ID, Move, StatID} from '@pkmn/data';
import {attacking, chain, chained, consultedIn, defending, edible, engagement, grounded, modify, truncate} from '../mechanics';
import type {Adjustment, Answering, DamageStat, Engagement, Landing, Modifier, Role, Scope} from '../mechanics';
import {defencesSwapped, hasAbility, ignoringAbility, immunityNegated, knobsOf, movesOf, scope, selfBuild, selfVitals, stepsAgainst, storedStat, tablesOf, underGravity, weighedDown} from '../mechanics';
import type {Distribution} from '../probability';
import {evenly, flatMap, label} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {fainted, places, samePlace, vitalsAt} from '../state';
import {attacked, spreads} from './target';
import {critKey, critical} from './crit';
import {boosted} from './speed';
import {piercedForAQuarter} from './protect';
import {immunityIgnored} from './immunity';
import {isBondedHit} from './hits';

const ROLLS = 16;

const STAB = 3 / 2;

const TERA_STAB = 2;

const STELLAR = 'Stellar';

const CRIT_MODIFIER = 3 / 2;

const NEUTRAL_TYPE = '???';

const BURN = 'brn' as ID;

const GUTS = 'guts' as ID;

export const VARIABLE_POWER: readonly string[] = [
  'acrobatics',
  'assurance',
  'avalanche',
  'barbbarrage',
  'beatup',
  'boltbeak',
  'brine',
  'collisioncourse',
  'crushgrip',
  'dragonenergy',
  'echoedvoice',
  'electroball',
  'electrodrift',
  'eruption',
  'expandingforce',
  'facade',
  'ficklebeam',
  'firepledge',
  'fishiousrend',
  'flail',
  'frustration',
  'furycutter',
  'fusionbolt',
  'fusionflare',
  'grassknot',
  'grasspledge',
  'gravapple',
  'gyroball',
  'hardpress',
  'heatcrash',
  'heavyslam',
  'hex',
  'iceball',
  'infernalparade',
  'knockoff',
  'lashout',
  'lastrespects',
  'lowkick',
  'mistyexplosion',
  'payback',
  'pikapapow',
  'powertrip',
  'psyblade',
  'punishment',
  'pursuit',
  'ragefist',
  'retaliate',
  'return',
  'revenge',
  'reversal',
  'risingvoltage',
  'rollout',
  'round',
  'smellingsalts',
  'solarbeam',
  'solarblade',
  'spitup',
  'stompingtantrum',
  'storedpower',
  'temperflare',
  'terablast',
  'tripleaxel',
  'triplekick',
  'trumpcard',
  'veeveevolley',
  'venoshock',
  'wakeupslap',
  'waterpledge',
  'watershuriken',
  'waterspout',
  'wringout',
];

export type Hit = Landing & {
  readonly roll: number;
};

export function damageKey(damage: number): string {
  return String(damage);
}

type Consulted = {readonly entry: Answering<'damage'>; readonly role: Role};

function borneByBoth(view: Engagement, hook: 'damage'): readonly Consulted[] {
  return consultedIn(view, hook)
    .map(({entry, role}) => ({entry, role}))
    .sort((a, b) => (b.entry.damageOrder ?? 0) - (a.entry.damageOrder ?? 0));
}

function behindTheMove(consulted: readonly Consulted[]): readonly Consulted[] {
  return consulted.filter(({role}) => role !== 'target');
}

function applied(value: number, adjustments: readonly (Adjustment | null)[]): number {
  let modifier = 1;
  let current = value;
  for (const adjustment of adjustments) {
    if (adjustment === null) continue;
    if (adjustment.kind === 'chain') modifier = chain(modifier, adjustment.modifier);
    else current = adjustment.value;
  }
  return modifier === 1 ? current : modify(current, modifier);
}

const TERA_FLOOR = 60;

const ENDLESSLY_STELLAR = 'terapagosstellar' as ID;

const STELLAR_STAB: Modifier = [4915, 4096];

function startingPower(view: Engagement, move: Move): number {
  const powers = movesOf(view.state).powers;
  const formula = powers[move.id]?.power;
  if (formula === undefined) {
    if (VARIABLE_POWER.includes(move.id) && powers[move.id] === undefined) {
      refuse(`the move "${move.name}" works out its own base power, which this does not model`);
    }
    if (move.basePower === 0) refuse(`the move "${move.name}" has no base power to work from`);
    return move.basePower;
  }
  return Math.max(1, Math.floor(formula(view, move)));
}

function stellarBoosts(view: Engagement): boolean {
  const {stellar} = knobsOf(view.state);
  if (stellar === 'refused') refuse(`a Stellar terastallised attacker boosts each type once, which this does not track over a turn`);
  return stellar === 'boosts' || selfBuild(attacking(view)).species.id === ENDLESSLY_STELLAR;
}

function teraFloored(view: Engagement, move: Move, power: number): number {
  const {terastallized, types} = selfVitals(attacking(view));
  if (terastallized === null) return power;
  const raised = terastallized === STELLAR ? stellarBoosts(view) : types.includes(move.type);
  if (!raised || power >= TERA_FLOOR || move.priority > 0 || move.multihit !== undefined) return power;
  if (terastallized === STELLAR && isBondedHit(move) && selfBuild(attacking(view)).species.id !== ENDLESSLY_STELLAR) return power;
  if ((move.basePower === 0 || move.basePower === 150) && movesOf(view.state).powers[move.id]?.power !== undefined) return power;
  return TERA_FLOOR;
}

type Powering = {
  readonly order: number;
  readonly adjust: (power: number) => Adjustment | null;
  readonly allied?: boolean;
};

function fieldwide(view: Engagement): readonly Answering<'damage'>[] {
  const seen = new Set<string>();
  const found: Answering<'damage'>[] = [];
  for (const place of places(view.state)) {
    const holder = scope(view.state, place);
    const vitals = selfVitals(holder);
    const entry = tablesOf(view.state).abilities[vitals.ability.id];
    if (fainted(vitals) || entry?.fieldBasePower === undefined || ignoringAbility(holder) || seen.has(vitals.ability.id)) continue;
    seen.add(vitals.ability.id);
    found.push(entry);
  }
  return found;
}

export function basePowerOf(view: Engagement, move: Move, typeMod: number): number {
  let power = startingPower(view, move);
  const own = movesOf(view.state).powers[move.id]?.basePower;
  const chainOrder: Powering[] = own === undefined ? [] : [{order: 0, adjust: () => own(view, move, typeMod)}];
  for (const {entry, role} of borneByBoth(view, 'damage')) {
    const hook = role === 'target' ? entry.foeBasePower : entry.basePower;
    if (hook !== undefined) chainOrder.push({order: entry.damageOrder ?? 0, adjust: current => hook(view, move, current)});
  }
  for (const {entry, role} of consultedIn(view, 'allied')) {
    const hook = entry.allyBasePower;
    if (role !== 'attackerAlly' || hook === undefined) continue;
    chainOrder.push({order: entry.damageOrder ?? 0, adjust: current => hook(view, move, current), allied: true});
  }
  for (const entry of fieldwide(view)) {
    const hook = entry.fieldBasePower;
    if (hook !== undefined) chainOrder.push({order: entry.damageOrder ?? 0, adjust: () => hook(view, move)});
  }
  chainOrder.sort((a, b) => b.order - a.order);
  let modifier = 1;
  let chains = 0;
  let fromAnAlly = false;
  for (const {adjust, allied} of chainOrder) {
    const adjustment = adjust(modify(power, modifier));
    if (adjustment === null) continue;
    if (adjustment.kind === 'chain') {
      modifier = chain(modifier, adjustment.modifier);
      chains++;
      fromAnAlly = fromAnAlly || allied === true;
    } else power = adjustment.value;
  }
  if (fromAnAlly && chains > UNORDERED_CHAIN) {
    refuse(
      `an ally's base power modifier joins ${chains - 1} others on "${move.name}", and their order is decided by speed, which this does not model`
    );
  }
  return teraFloored(view, move, Math.max(1, modifier === 1 ? power : modify(power, modifier)));
}

type Overrides = {
  readonly overrideOffensiveStat?: DamageStat;
  readonly overrideDefensiveStat?: DamageStat;
  readonly overrideOffensivePokemon?: string;
};

type Half = {
  readonly stat: DamageStat;
  readonly read: DamageStat;
  readonly from: 'attacker' | 'target';
  readonly offensive: boolean;
};

const SWAPPED: {readonly [K in DamageStat]?: DamageStat} = {def: 'spd', spd: 'def'};

function halves(view: Engagement, move: Move, physical: boolean): readonly [Half, Half] {
  const declared = move as unknown as Overrides;
  const own = declared.overrideOffensiveStat;
  const read = own === undefined || !defencesSwapped(attacking(view)) ? own : SWAPPED[own];
  const attack = physical ? 'atk' : 'spa';
  const defense = declared.overrideDefensiveStat ?? (physical ? 'def' : 'spd');
  const from = declared.overrideOffensivePokemon === 'target' ? 'target' : 'attacker';
  return [
    {stat: attack, read: read ?? attack, from, offensive: true},
    {stat: defense, read: defense, from: 'target', offensive: false},
  ];
}

const RUINED = 0xc00;

function ruinsOf(view: Scope): StatID | undefined {
  if (ignoringAbility(view)) return undefined;
  return tablesOf(view.state).abilities[selfVitals(view).ability.id]?.ruins;
}

function ruined(view: Engagement, owner: Scope, stat: StatID): Adjustment | null {
  if (ruinsOf(owner) === stat) return null;
  const {state} = view;
  const holder = places(state).find(
    place => !samePlace(place, owner.self) && !fainted(vitalsAt(state, place)) && ruinsOf(scope(state, place)) === stat
  );
  return holder === undefined ? null : chained(RUINED);
}

function statOf(view: Engagement, move: Move, half: Half, stage: number): number {
  const owner = half.from === 'attacker' ? attacking(view) : defending(view);
  const raw = boosted(storedStat(owner, half.read as StatID), stage);
  const consulted = borneByBoth(view, 'damage');
  const own = consulted.map(({entry, role}) => {
    const owns = role === 'field' || (half.offensive ? role === 'attacker' : role === 'target');
    const hook = owns ? entry.modifyStat : entry.foeModifyStat;
    return hook?.(view, move, half.stat, raw) ?? null;
  });
  const ruin = ruined(view, half.offensive ? attacking(view) : defending(view), half.stat as StatID);
  if (ruin !== null && own.filter(adjustment => adjustment?.kind === 'chain').length >= UNORDERED_CHAIN) {
    refuse(
      `a Ruin ability joins two other modifiers on ${half.stat} for "${move.name}", and their order is decided by speed, which this does not model`
    );
  }
  return applied(raw, [...own, ruin]);
}

function stageFor(view: Engagement, move: Move, half: Half, crit: boolean): number {
  const place = half.from === 'attacker' ? view.attacker : view.target;
  const stage = vitalsAt(view.state, place).boosts[half.read];
  if (half.offensive && (move.ignoreOffensive || (crit && stage < 0))) return 0;
  if (!half.offensive && (move.ignoreDefensive || (crit && stage > 0))) return 0;
  const watching: Role = half.offensive ? 'target' : 'attacker';
  if (borneByBoth(view, 'damage').some(({entry, role}) => role === watching && (entry.ignoresBoosts?.(view) ?? false))) return 0;
  return stage;
}

function stabFor(view: Engagement, move: Move): number | Modifier {
  const attacker = attacking(view);
  const vitals = selfVitals(attacker);
  const terastallized = vitals.terastallized;
  const before = terastallized === null ? vitals.types : selfBuild(attacker).species.types;
  const matched = move.forceSTAB || vitals.types.includes(move.type) || before.includes(move.type);
  if (terastallized === STELLAR) {
    if (stellarBoosts(view)) return matched ? TERA_STAB : STELLAR_STAB;
    return matched ? STAB : 1;
  }
  let stab = terastallized === move.type && before.includes(move.type) ? TERA_STAB : matched ? STAB : 1;
  for (const {entry} of behindTheMove(borneByBoth(view, 'damage'))) stab = entry.modifySTAB?.(view, move, stab) ?? stab;
  return stab;
}

function shelled(view: Engagement, move: Move): boolean {
  const steps = typeSteps(view, move);
  return consultedIn(view, 'damage').some(({role, entry}) => role === 'target' && (entry.shells?.(view, move, steps) ?? false));
}

export function effectiveness(view: Engagement, move: Move, firstHit: Engagement = view): number {
  return shelled(firstHit, move) ? -1 : typeSteps(view, move);
}

function typeSteps(view: Engagement, move: Move): number {
  if (move.type === NEUTRAL_TYPE) return 0;
  if ((move.type as string) === STELLAR && selfVitals(defending(view)).terastallized !== null) return 1;
  const chart = view.state.build.gen.types.get(move.type);
  if (chart === undefined) refuse(`this generation has no type "${move.type}"`);
  const holder = defending(view);
  const negated = immunityNegated(holder);
  if (move.type === 'Ground' && !grounded(holder, negated)) {
    if (!immunityIgnored(view, move)) refuse(`Ground does not affect a target that is not grounded, which the hit steps decide rather than the damage formula`);
    if (selfVitals(holder).types.includes('Flying')) return 0;
  }
  if (move.type === 'Ground' && weighedDown(holder) && !underGravity(holder) && selfVitals(holder).types.includes('Flying')) return 0;
  let steps = 0;
  for (const defendingType of selfVitals(holder).types) {
    const value = chart.effectiveness[defendingType];
    if (value === 0 && (negated || immunityIgnored(view, move))) continue;
    if (value === 0) refuse(`${move.type} does not affect a ${defendingType} target, which the hit steps decide rather than the damage formula`);
    steps += stepsAgainst(view, move, defendingType, value);
  }
  const neutral = consultedIn(view, 'damage').some(({role, entry}) => role === 'target' && (entry.neutralizes?.(view, move) ?? false));
  return neutral ? 0 : Math.max(-6, Math.min(6, steps));
}

type Charge = {
  readonly view: Engagement;
  readonly move: Move;
  readonly consulted: readonly Consulted[];
  readonly guarding: readonly Answering<'allied'>[];
  readonly landing: Landing;
  readonly typeMod: number;
  readonly stab: number | Modifier | null;
  readonly burned: boolean;
  readonly pierced: boolean;
  readonly base: number;
};

function charged(battle: Battle, place: Participant, move: Move, landing: Landing, target: Participant): Charge {
  const {crit, typeMod} = landing;
  const view = engagement(battle, place, target);
  if (move.category === 'Status') refuse(`the move "${move.name}" deals no damage`);
  if (move.damage !== undefined) refuse(`the move "${move.name}" deals a fixed amount of damage, which this does not model`);
  if (move.ohko) refuse(`the move "${move.name}" wins by a one-hit KO rule this does not model`);

  const power = basePowerOf(view, move, typeMod);
  const physical = move.category === 'Physical';
  const [offence, defence] = halves(view, move, physical);
  const attack = statOf(view, move, offence, stageFor(view, move, offence, crit));
  const defense = statOf(view, move, defence, stageFor(view, move, defence, crit));
  const level = selfBuild(attacking(view)).level;

  let damage = truncate(truncate(truncate(truncate((2 * level) / 5 + 2) * power * attack) / defense) / 50) + 2;
  if (spreads(battle, place, move)) damage = modify(damage, 3, 4);
  else if (isBondedHit(move)) damage = modify(damage, 1, 4);

  const consulted = borneByBoth(view, 'damage');
  const weathering = behindTheMove(consulted);
  const claimed = weathering.filter(({role, entry}) => role === 'attacker' && entry.claimsWeather === true);
  damage = applied(
    damage,
    (claimed.length > 0 ? claimed : weathering).map(({entry}) => entry.weatherModifyDamage?.(view, move, landing, damage) ?? null)
  );
  if (crit) damage = truncate(damage * CRIT_MODIFIER);

  const attacker = selfVitals(attacking(view));
  return {
    view,
    move,
    consulted,
    guarding: consultedIn(view, 'allied')
      .filter(({role}) => role === 'targetAlly')
      .map(({entry}) => entry),
    landing,
    typeMod,
    stab: move.type === NEUTRAL_TYPE ? null : stabFor(view, move),
    burned:
      attacker.status?.id === BURN &&
      physical &&
      !hasAbility(attacking(view), GUTS) &&
      !(movesOf(view.state).powers[move.id]?.ignoresBurn?.(view) ?? false),
    pierced: piercedForAQuarter(view, move),
    base: damage,
  };
}

const WEAKENED = 0x800;

const UNORDERED_CHAIN = 2;

function weakens(view: Engagement, entry: Answering<'damage'>, move: Move, landing: Landing): boolean {
  return landing.substitute !== true && (entry.weakens?.(view, move, landing) ?? false) && edible(defending(view));
}

export function weakened(view: Engagement, move: Move, landing: Landing): boolean {
  return borneByBoth(view, 'damage').some(({entry, role}) => role === 'target' && weakens(view, entry, move, landing));
}

function rolled(charge: Charge, roll: number): number {
  const {view, move, consulted, landing, typeMod} = charge;
  let damage = truncate(truncate(charge.base * (100 - roll)) / 100);
  if (typeof charge.stab === 'number') damage = modify(damage, charge.stab);
  else if (charge.stab !== null) damage = modify(damage, charge.stab[0], charge.stab[1]);
  for (let step = 0; step < typeMod; step++) damage *= 2;
  for (let step = 0; step > typeMod; step--) damage = truncate(damage / 2);
  if (charge.burned) damage = modify(damage, 1, 2);
  const own = consulted.map(({entry, role}) => {
    if (role === 'target' && entry.weakens !== undefined) return weakens(view, entry, move, landing) ? chained(WEAKENED) : null;
    if (role === 'target' && entry.ripens === true) return weakened(view, move, landing) ? chained(WEAKENED) : null;
    const hook = role === 'target' ? entry.foeModifyDamage : entry.modifyDamage;
    return hook?.(view, move, landing, damage) ?? null;
  });
  const guarded = charge.guarding.map(entry => entry.allyFoeModifyDamage?.(view, move, landing, damage) ?? null);
  const chains = [...own, ...guarded].filter(adjustment => adjustment?.kind === 'chain').length;
  if (guarded.some(adjustment => adjustment !== null) && chains > UNORDERED_CHAIN) {
    refuse(`an ally's damage modifier joins ${chains - 1} others on "${move.name}", and their order is decided by speed, which this does not model`);
  }
  damage = applied(damage, [...own, ...guarded]);
  if (charge.pierced) damage = modify(damage, 1, 4);
  return damage === 0 ? 1 : truncate(damage, 16);
}

export function damageAt(battle: Battle, place: Participant, move: Move, hit: Hit): number {
  return rolled(charged(battle, place, move, {crit: hit.crit, typeMod: hit.typeMod}, attacked(battle, place, move)), hit.roll);
}

export function damagesAt(
  battle: Battle,
  place: Participant,
  move: Move,
  landing: Landing,
  target: Participant = attacked(battle, place, move)
): Distribution<number> {
  const charge = charged(battle, place, move, landing, target);
  const damages: number[] = [];
  for (let roll = 0; roll < ROLLS; roll++) damages.push(rolled(charge, roll));
  return evenly(damages, damageKey);
}

export function typeModOf(
  battle: Battle,
  place: Participant,
  move: Move,
  target: Participant = attacked(battle, place, move),
  firstHit: Battle = battle
): number {
  return effectiveness(engagement(battle, place, target), move, engagement(firstHit, place, target));
}

export function damageRoll(battle: Battle, place: Participant, move: Move): Distribution<number> {
  const typeMod = typeModOf(battle, place, move);
  return flatMap(critical(battle, place, move), damageKey, crit => label(damagesAt(battle, place, move, {crit, typeMod}), 'crits', crit ? 1 : 0));
}

export {critKey};
