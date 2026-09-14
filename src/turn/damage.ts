import type {ID, Move, StatID} from '@pkmn/data';
import {CONDITIONS, attacking, borneBy, chain, defending, engagement, modify, onField, ownConditions, participation, truncate} from '../mechanics';
import type {Adjustment, DamageStat, Engagement, Landing, Participation} from '../mechanics';
import {selfBuild, selfVitals} from '../mechanics';
import type {Distribution} from '../probability';
import {evenly, flatMap, label} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {vitalsAt} from '../state';
import {attacked} from './target';
import {critKey, critical} from './crit';
import {boosted} from './speed';

const ROLLS = 16;

const STAB = 3 / 2;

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

type Role = 'attacker' | 'defender' | 'field';

type Consulted = {readonly entry: Participation; readonly role: Role};

function borneByBoth(view: Engagement, hook: 'damage'): readonly Consulted[] {
  const attacker = attacking(view);
  const target = defending(view);
  const collected: Consulted[] = [];
  for (const entry of borneBy(attacker, hook)) collected.push({entry, role: 'attacker'});
  for (const condition of ownConditions(attacker)) {
    collected.push({entry: participation(CONDITIONS, 'side condition', condition.id, hook), role: 'attacker'});
  }
  for (const entry of borneBy(target, hook)) collected.push({entry, role: 'defender'});
  for (const condition of ownConditions(target)) {
    collected.push({entry: participation(CONDITIONS, 'side condition', condition.id, hook), role: 'defender'});
  }
  for (const entry of onField(attacker, hook)) collected.push({entry, role: 'field'});
  return collected.sort((a, b) => (b.entry.damageOrder ?? 0) - (a.entry.damageOrder ?? 0));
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

export function basePowerOf(view: Engagement, move: Move): number {
  if (VARIABLE_POWER.includes(move.id)) refuse(`the move "${move.name}" works out its own base power, which this does not model`);
  if (move.basePower === 0) refuse(`the move "${move.name}" has no base power to work from`);
  const consulted = borneByBoth(view, 'damage');
  let modifier = 1;
  let power = move.basePower;
  for (const {entry} of consulted) {
    const adjustment = entry.basePower?.(view, move, modify(power, modifier)) ?? null;
    if (adjustment === null) continue;
    if (adjustment.kind === 'chain') modifier = chain(modifier, adjustment.modifier);
    else power = adjustment.value;
  }
  return Math.max(1, modifier === 1 ? power : modify(power, modifier));
}

function statOf(view: Engagement, move: Move, stat: DamageStat, stage: number): number {
  const offensive = stat === 'atk' || stat === 'spa';
  const owner = offensive ? attacking(view) : defending(view);
  const raw = boosted(selfBuild(owner).stats[stat as StatID], stage);
  const consulted = borneByBoth(view, 'damage');
  return applied(
    raw,
    consulted.map(({entry, role}) => {
      const owns = role === 'field' || (offensive ? role === 'attacker' : role === 'defender');
      const hook = owns ? entry.modifyStat : entry.foeModifyStat;
      return hook?.(view, move, stat, raw) ?? null;
    })
  );
}

function stageFor(view: Engagement, move: Move, stat: DamageStat, crit: boolean): number {
  const offensive = stat === 'atk' || stat === 'spa';
  const place = offensive ? view.attacker : view.target;
  const stage = vitalsAt(view.state, place).boosts[stat];
  if (offensive && (move.ignoreOffensive || (crit && stage < 0))) return 0;
  if (!offensive && (move.ignoreDefensive || (crit && stage > 0))) return 0;
  const watching = offensive ? defending(view) : attacking(view);
  if (borneBy(watching, 'damage').some(entry => entry.ignoresBoosts?.(view) ?? false)) return 0;
  return stage;
}

function stabFor(view: Engagement, move: Move): number {
  const attacker = attacking(view);
  const vitals = selfVitals(attacker);
  const base = move.forceSTAB || vitals.types.includes(move.type) ? STAB : 1;
  const terastallized = vitals.terastallized;
  if (terastallized === move.type && selfBuild(attacker).species.types.includes(move.type)) return 2;
  let stab = base;
  for (const {entry} of borneByBoth(view, 'damage')) stab = entry.modifySTAB?.(view, move, stab) ?? stab;
  return stab;
}

export function effectiveness(view: Engagement, move: Move): number {
  const chart = view.state.build.gen.types.get(move.type);
  if (chart === undefined) refuse(`this generation has no type "${move.type}"`);
  let steps = 0;
  for (const defendingType of selfVitals(defending(view)).types) {
    const value = chart.effectiveness[defendingType];
    if (value === 0) refuse(`${move.type} does not affect a ${defendingType} target, which the hit steps decide rather than the damage formula`);
    steps += value === 2 ? 1 : value === 0.5 ? -1 : 0;
  }
  return Math.max(-6, Math.min(6, steps));
}

type Charge = {
  readonly view: Engagement;
  readonly move: Move;
  readonly consulted: readonly Consulted[];
  readonly landing: Landing;
  readonly typeMod: number;
  readonly stab: number | null;
  readonly burned: boolean;
  readonly base: number;
};

function charged(battle: Battle, place: Participant, move: Move, crit: boolean, typeMod: number): Charge {
  const view = engagement(battle, place, attacked(battle, place, move));
  if (move.category === 'Status') refuse(`the move "${move.name}" deals no damage`);
  if (move.damage !== undefined) refuse(`the move "${move.name}" deals a fixed amount of damage, which this does not model`);
  if (move.ohko) refuse(`the move "${move.name}" wins by a one-hit KO rule this does not model`);

  const power = basePowerOf(view, move);
  const physical = move.category === 'Physical';
  const attackStat: DamageStat = physical ? 'atk' : 'spa';
  const defenseStat: DamageStat = physical ? 'def' : 'spd';
  const attack = statOf(view, move, attackStat, stageFor(view, move, attackStat, crit));
  const defense = statOf(view, move, defenseStat, stageFor(view, move, defenseStat, crit));
  const level = selfBuild(attacking(view)).level;

  let damage = truncate(truncate(truncate(truncate((2 * level) / 5 + 2) * power * attack) / defense) / 50) + 2;

  const consulted = borneByBoth(view, 'damage');
  const landing: Landing = {crit, typeMod};
  damage = applied(
    damage,
    consulted.map(({entry}) => entry.weatherModifyDamage?.(view, move, landing, damage) ?? null)
  );
  if (crit) damage = truncate(damage * CRIT_MODIFIER);

  const attacker = selfVitals(attacking(view));
  return {
    view,
    move,
    consulted,
    landing,
    typeMod,
    stab: move.type === NEUTRAL_TYPE ? null : stabFor(view, move),
    burned: attacker.status?.id === BURN && physical && attacker.ability.id !== GUTS,
    base: damage,
  };
}

function rolled(charge: Charge, roll: number): number {
  const {view, move, consulted, landing, typeMod} = charge;
  let damage = truncate(truncate(charge.base * (100 - roll)) / 100);
  if (charge.stab !== null) damage = modify(damage, charge.stab);
  for (let step = 0; step < typeMod; step++) damage *= 2;
  for (let step = 0; step > typeMod; step--) damage = truncate(damage / 2);
  if (charge.burned) damage = modify(damage, 1, 2);
  damage = applied(
    damage,
    consulted.map(({entry, role}) => {
      const hook = role === 'defender' ? entry.foeModifyDamage : entry.modifyDamage;
      return hook?.(view, move, landing, damage) ?? null;
    })
  );
  return damage === 0 ? 1 : truncate(damage, 16);
}

export function damageAt(battle: Battle, place: Participant, move: Move, hit: Hit): number {
  return rolled(charged(battle, place, move, hit.crit, hit.typeMod), hit.roll);
}

export function damagesAt(battle: Battle, place: Participant, move: Move, landing: Landing): Distribution<number> {
  const charge = charged(battle, place, move, landing.crit, landing.typeMod);
  const damages: number[] = [];
  for (let roll = 0; roll < ROLLS; roll++) damages.push(rolled(charge, roll));
  return evenly(damages, damageKey);
}

export function typeModOf(battle: Battle, place: Participant, move: Move): number {
  return effectiveness(engagement(battle, place, attacked(battle, place, move)), move);
}

export function damageRoll(battle: Battle, place: Participant, move: Move): Distribution<number> {
  const typeMod = typeModOf(battle, place, move);
  return flatMap(critical(battle, place, move), damageKey, crit => label(damagesAt(battle, place, move, {crit, typeMod}), 'crits', crit ? 1 : 0));
}

export {critKey};
