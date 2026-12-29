import type {BoostID, BoostsTable, ID, Move, TypeName} from '@pkmn/data';
import {modify} from './arithmetic';
import {
  ALWAYS,
  NEVER,
  CURE,
  damages,
  heals,
  INERT,
  awaiting,
  chained,
  governedBy,
  raises,
  fixed,
  makesContact,
  CHEW,
  recovers,
  inSequence,
  onto,
  perhaps,
  sampled,
  type Residue,
  type Absorption,
  type AccuracyEffect,
  type Adjustment,
  type Affliction,
  type BasePowerHook,
  type BlocksBoostHook,
  type BlocksStatusHook,
  type BlocksVolatileHook,
  type BoostTable,
  type Chance,
  type Retort,
  type DamageStat,
  type Endurance,
  type FormeShift,
  type Participation,
  type Table,
} from './hooks';
import {
  buildAt,
  fainted,
  hasCondition,
  maxhp,
  places,
  samePlace,
  sideBuild,
  sideVitals,
  slotAt,
  teamMember,
  vitalsAt,
  type Participant,
  type PokemonBuild,
  type Target,
} from '../state';
import {refuse} from '../refuse';
import {
  acrossSides,
  attacking,
  defending,
  grounded,
  hasAbility,
  immunityNegated,
  plusOrMinus,
  underGravity,
  weighedDown,
  scope,
  selfBuild,
  selfDirected,
  selfVitals,
  terrain,
  weather,
  sheltered,
  skyOver,
  weatherSuppressed,
  powderProof,
  type Engagement,
  type Scope,
} from './scope';
import {BURN, FREEZE, HAIL, PARALYSIS, POISON, PRANKSTER, RAIN, SAND, SANDSTORM, SLEEP, SNOW, SUN, TOXIC, typeBlocks} from './status';
import {knobsOf, movesOf, tablesOf} from './layers';

const CONFUSION = 'confusion' as ID;

const FLINCH = 'flinch' as ID;

const FLASH_FIRE = 'flashfire' as ID;

const ATTRACT = 'attract' as ID;

const TAUNT = 'taunt' as ID;

const OBLIVIOUS_TO: readonly ID[] = ['attract', 'captivate', 'taunt'] as ID[];

const SHIELD_DUST = 'shielddust' as ID;

const GRASSY_TERRAIN = 'grassyterrain' as ID;

const TOXIC_SPIKES = 'toxicspikes' as ID;

const MUMMY = 'mummy' as ID;

const LINGERING_AROMA = 'lingeringaroma' as ID;

const PARENTAL_BOND = 'parentalbond' as ID;

const CHARGE = 'charge' as ID;

const TAILWIND = 'tailwind' as ID;

const DISABLE = 'disable' as ID;

const STRUGGLE = 'struggle' as ID;

const PERISH_SONG = 'perishsong' as ID;

function perishes(view: Engagement, move: Move): Retort | null {
  if (!makesContact(move) || hasCondition(selfVitals(attacking(view)).volatiles, PERISH_SONG)) return null;
  return {kind: 'mutualVolatile', id: PERISH_SONG};
}

const DISGUISED: {readonly [id: string]: ID} = {mimikyu: 'mimikyubusted' as ID, mimikyutotem: 'mimikyubustedtotem' as ID};

function disguised(view: Scope): boolean {
  return DISGUISED[selfBuild(view).species.id] !== undefined;
}

const DISGUISE: Participation = {
  hitOrder: 1,
  damageTaken: view => (disguised(defending(view)) ? {damage: 0, consumesItem: false, busts: true} : null),
  blocksCrit: (view, move) => disguised(defending(view)) && !sheltered(view, move),
  neutralizes: (view, move) => move.category !== 'Status' && disguised(defending(view)) && !sheltered(view, move),
  transforms: view => {
    const busted = DISGUISED[selfBuild(view).species.id];
    if (busted === undefined || !selfVitals(view).busted) return null;
    return {forme: busted, permanent: true, busted: true, damage: selfBuild(view).stats.hp / 8};
  },
  blocksBacklash: () => false,
  blocksResidual: () => false,
};

const EISCUE = 'eiscue' as ID;

const NOICE = 'eiscuenoice' as ID;

const ICY: readonly string[] = ['hail', 'snowscape'];

function iceFaced(view: Scope): boolean {
  return selfBuild(view).species.id === EISCUE;
}

function physical(move: Move | null): boolean {
  return move !== null && move.category === 'Physical';
}

const ICE_FACE: Participation = {
  hitOrder: 1,
  damageTaken: (view, move) => (physical(move) && iceFaced(defending(view)) ? {damage: 0, consumesItem: false, busts: true} : null),
  blocksCrit: (view, move) => physical(move) && iceFaced(defending(view)) && !sheltered(view, move),
  neutralizes: (view, move) => physical(move) && iceFaced(defending(view)) && !sheltered(view, move),
  transforms: view => (iceFaced(view) && selfVitals(view).busted ? {forme: NOICE, permanent: true, busted: true, damage: 0} : null),
  weatherChanges: view => {
    const weather = view.state.vitals.field.weather;
    if (selfBuild(view).species.id !== NOICE || weather === null || !ICY.includes(weather.id) || weatherSuppressed(view.state)) return null;
    return {forme: EISCUE, permanent: true, busted: false, damage: 0};
  },
  blocksBacklash: () => false,
  blocksResidual: () => false,
};

const CRAMORANT = 'cramorant' as ID;

const GULPING = 'cramorantgulping' as ID;

const GORGING = 'cramorantgorging' as ID;

const SURF = 'surf' as ID;

const GULP_MISSILE: Participation = {
  sourcePrimaryHit: (view, move) => {
    const user = attacking(view);
    if (move.id !== SURF || selfBuild(user).species.id !== CRAMORANT) return null;
    const gorged = selfVitals(user).hp <= selfBuild(user).stats.hp / 2;
    return {forme: gorged ? GORGING : GULPING, permanent: false, busted: false, damage: 0};
  },
  damagingHit: view => {
    const forme = selfBuild(defending(view)).species.id;
    if ((forme !== GULPING && forme !== GORGING) || selfVitals(attacking(view)).hp === 0) return null;
    const follow: Retort =
      forme === GULPING ? {kind: 'foeBoost', boosts: {def: -1}} : {kind: 'inflict', afflictions: [{status: PARALYSIS, chance: [1, 1]}]};
    return {kind: 'sequence', steps: [{kind: 'hurt', amount: selfBuild(attacking(view)).stats.hp / 4}, follow, {kind: 'forme', forme: CRAMORANT}]};
  },
};

const AURA_BREAK = 'aurabreak' as ID;

function auraBroken(view: Engagement): boolean {
  const breaking = view.state.active?.ignoresAbility ?? false;
  return places(view.state).some(place => {
    const holder = scope(view.state, place);
    if (fainted(selfVitals(holder)) || !hasAbility(holder, AURA_BREAK)) return false;
    return !breaking || samePlace(place, view.attacker);
  });
}

function aura(type: string): Participation {
  return {
    damageOrder: 20,
    fieldBasePower: (view, move) =>
      move.type === type && move.category !== 'Status' && !selfDirected(view) ? chained(auraBroken(view) ? 3072 : 5448) : null,
  };
}

const DAMP = 'damp' as ID;

export function dampened(view: Engagement): boolean {
  if (view.state.active?.ignoresAbility ?? false) return false;
  return places(view.state).some(place => {
    const holder = scope(view.state, place);
    return !fainted(selfVitals(holder)) && hasAbility(holder, DAMP);
  });
}

const DRAGON_DARTS_BERSERK = 'Berserk after a move that picks its targets as it goes counts only the last hit, which this does not track';

function halfway(boosts: Partial<BoostsTable>, lastHitOnly: boolean): Participation {
  return {
    halfway: (_view, move) => {
      if (lastHitOnly && move.smartTarget === true) refuse(DRAGON_DARTS_BERSERK);
      return boosts;
    },
    holdsHealingBerries: true,
    blocksResidual: () => false,
    blocksBacklash: () => false,
  };
}

function gorillaLocked(view: Scope, move: Move): boolean {
  const lock = selfVitals(view).abilityState['choiceLock'];
  return typeof lock === 'string' && lock !== '' && lock !== move.id && move.id !== STRUGGLE;
}

function slowed(view: Scope): boolean {
  const counter = selfVitals(view).abilityState['counter'];
  return typeof counter === 'number' && counter > 0;
}

const OVERLORD_POWER: readonly number[] = [4096, 4506, 4915, 5325, 5734, 6144];

function overlordPower(view: Scope): number | null {
  const fallen = selfVitals(view).abilityState['fallen'];
  if (fallen === undefined) return null;
  const power = typeof fallen === 'number' ? OVERLORD_POWER[fallen] : undefined;
  if (power === undefined) refuse(`Supreme Overlord cannot count ${String(fallen)} fallen allies`);
  return power === 4096 ? null : power;
}

const BONDED = 'greninjabond' as ID;

const ASH = 'greninjaash' as ID;

function memberOf(view: Scope): PokemonBuild {
  return teamMember(sideBuild(view.state, view.self.side), slotAt(view.state, view.self).index);
}

function shiftTo(view: Scope, forme: ID, permanent = false, change: Partial<FormeShift> = {}): FormeShift | null {
  return selfBuild(view).species.id === forme ? null : {forme, permanent, damage: 0, ...change};
}

function settledForme(view: Scope, base: string): void {
  const member = memberOf(view);
  if ((member.species as unknown as {readonly battleOnly?: unknown}).battleOnly !== undefined) {
    refuse(`${member.species.name} is a forme ${base}'s ability works out from its health or the weather; name ${base} instead`);
  }
}

function schooled(view: Scope): FormeShift | null {
  const build = selfBuild(view);
  const vitals = selfVitals(view);
  if (memberOf(view).species.baseSpecies !== 'Wishiwashi' || build.level < 20 || vitals.hp <= 0) return null;
  return shiftTo(view, (vitals.hp > build.stats.hp / 4 ? 'wishiwashischool' : 'wishiwashi') as ID);
}

function shielded(view: Scope): FormeShift | null {
  const member = memberOf(view);
  const vitals = selfVitals(view);
  if (member.species.baseSpecies !== 'Minior' || vitals.hp <= 0) return null;
  return shiftTo(view, vitals.hp > selfBuild(view).stats.hp / 2 ? ('miniormeteor' as ID) : member.species.id);
}

function meteor(view: Scope): boolean {
  return selfBuild(view).species.id === 'miniormeteor';
}

function zen(view: Scope): FormeShift | null {
  const member = memberOf(view);
  const build = selfBuild(view);
  const vitals = selfVitals(view);
  if (member.species.baseSpecies !== 'Darmanitan' || vitals.hp <= 0) return null;
  const meditating = ['Zen', 'Galar-Zen'].includes(build.species.forme);
  const half = build.stats.hp / 2;
  if (vitals.hp <= half && !meditating) {
    const forme = (member.species.name.includes('Galar') ? 'darmanitangalarzen' : 'darmanitanzen') as ID;
    return {forme, permanent: false, damage: 0, opens: ZEN_MODE};
  }
  if (vitals.hp > half && meditating) return {forme: member.species.id, permanent: false, damage: 0, closes: ZEN_MODE};
  return null;
}

const ZEN_MODE = 'zenmode' as ID;

const STEALTH_ROCK = 'stealthrock' as ID;

function constructed(view: Scope): FormeShift | null {
  const vitals = selfVitals(view);
  if (memberOf(view).species.baseSpecies !== 'Zygarde' || vitals.hp <= 0) return null;
  if (selfBuild(view).species.id === 'zygardecomplete' || vitals.hp > selfBuild(view).stats.hp / 2) return null;
  return {forme: 'zygardecomplete' as ID, permanent: true, damage: 0};
}

function hungry(view: Scope): FormeShift | null {
  if (memberOf(view).species.baseSpecies !== 'Morpeko' || selfVitals(view).terastallized !== null) return null;
  return shiftTo(view, (selfBuild(view).species.name === 'Morpeko' ? 'morpekohangry' : 'morpeko') as ID);
}

function forecast(view: Scope): FormeShift | null {
  const member = memberOf(view);
  if (member.species.baseSpecies !== 'Castform' || fainted(selfVitals(view))) return null;
  const sky = skyOver(view);
  const forme =
    sky !== null && SUN.includes(sky)
      ? 'castformsunny'
      : sky !== null && RAIN.includes(sky)
        ? 'castformrainy'
        : sky !== null && SNOW.includes(sky)
          ? 'castformsnowy'
          : member.species.id;
  return shiftTo(view, forme as ID);
}

function blooming(view: Scope): FormeShift | null {
  const member = memberOf(view);
  if (member.species.baseSpecies !== 'Cherrim' || fainted(selfVitals(view))) return null;
  return shiftTo(view, sunnyFor(view) ? ('cherrimsunshine' as ID) : member.species.id);
}

function stanced(view: Scope, move: Move): FormeShift | null {
  if (memberOf(view).species.baseSpecies !== 'Aegislash') return null;
  if (move.category === 'Status' && move.id !== 'kingsshield') return null;
  return shiftTo(view, (move.id === 'kingsshield' ? 'aegislash' : 'aegislashblade') as ID);
}

function forming(shift: (view: Scope) => FormeShift | null): (view: Scope) => Residue | null {
  return view => {
    const found = shift(view);
    return found === null ? null : {kind: 'forme', shift: found, state: null};
  };
}

function curses(view: Engagement, move: Move): Retort | null {
  if (hasCondition(selfVitals(attacking(view)).volatiles, DISABLE)) return null;
  if (move.flags['futuremove'] === 1 || move.id === STRUGGLE) return null;
  return {kind: 'foeVolatile', id: DISABLE, chance: THIRTY};
}

function spreadsOnContact(id: ID): Participation {
  return {
    damagingHit: (view, move) => {
      const foe = selfVitals(attacking(view)).ability;
      if (foe.id === id || foe.flags?.['cantsuppress'] === 1) return null;
      return makesContact(move) ? {kind: 'foeAbility', id} : null;
    },
  };
}

const FLING = 'fling' as ID;

function curing(...cured: readonly ID[]) {
  return (_view: Scope, held: ID) => cured.includes(held);
}

function immuneTo(...statuses: readonly ID[]): Participation {
  return {blocksStatus: (_view, _move, status) => statuses.includes(status), cures: curing(...statuses)};
}

const POISONED: readonly ID[] = ['psn', 'tox'] as ID[];

export function strongerPoisoned(modifier: number): Participation {
  return {
    damageOrder: 19,
    basePower: (view, move) =>
      POISONED.includes(selfVitals(attacking(view)).status?.id ?? ('' as ID)) && move.category === 'Physical' ? chained(modifier) : null,
  };
}

const SHED_SKIN: Chance = [33, 100];

const HEALER: Chance = [3, 10];

const HARVEST: Chance = [1, 2];

const MOODY_STATS: readonly BoostID[] = ['atk', 'def', 'spa', 'spd', 'spe'];

const MOST_STAGES = 6;

function standingAround(view: Scope, who: 'allies' | 'foes'): readonly Participant[] {
  return places(view.state).filter(
    place => (who === 'foes' ? place.side !== view.self.side : place.side === view.self.side && !samePlace(place, view.self)) && !fainted(vitalsAt(view.state, place))
  );
}

function moodSwing(boosts: BoostsTable): Residue | null {
  const lowered = (raised: BoostID | null): Residue | null => {
    const kept: BoostTable = raised === null ? {} : {[raised]: 2};
    const falls = MOODY_STATS.filter(stat => boosts[stat] > -MOST_STAGES && stat !== raised).map(stat => raises({...kept, [stat]: -1}));
    return sampled(falls) ?? (raised === null ? null : raises(kept));
  };
  const rises = MOODY_STATS.filter(stat => boosts[stat] < MOST_STAGES);
  return rises.length === 0 ? lowered(null) : sampled(rises.map(raised => lowered(raised)!));
}

function inWeather(kinds: readonly ID[]) {
  return (view: Scope) => {
    const sky = skyOver(view);
    return sky !== null && kinds.includes(sky) ? chained(0x2000) : null;
  };
}

function evasiveInWeather(kinds: readonly ID[]) {
  return (view: Engagement): AccuracyEffect | null => {
    const active = weather(defending(view));
    return active !== null && kinds.includes(active.id) ? chained(0xccd) : null;
  };
}

export function endures(consumesItem: boolean) {
  return (view: Engagement, _move: Move | null, damage: number): Endurance | null => {
    const target = defending(view);
    const vitals = selfVitals(target);
    if (vitals.hp !== selfBuild(target).stats.hp || damage < vitals.hp) return null;
    return {damage: vitals.hp - 1, consumesItem};
  };
}

export function barbed(share: number) {
  return (view: Engagement, move: Move): Retort | null =>
    makesContact(move) ? {kind: 'hurt', amount: selfBuild(attacking(view)).stats.hp / share} : null;
}

function retaliatesWith(boosts: BoostTable, when: (move: Move) => boolean): Participation {
  return {damagingHit: (_view, move) => (when(move) ? {kind: 'boost', boosts} : null)};
}

function typedAs(...types: readonly string[]) {
  return (move: Move) => types.includes(move.type);
}

const SLOWS_ON_CONTACT: Participation = {
  damagingHit: (_view, move) => (makesContact(move) ? {kind: 'foeBoost', boosts: {spe: -1}} : null),
};

function contactStatus(...afflictions: readonly Affliction[]): Participation {
  return {damagingHit: (_view, move) => (makesContact(move) ? {kind: 'inflict', afflictions} : null)};
}

const THIRTY: Chance = [3, 10];

function hasSecondaries(move: Move): boolean {
  return (move.secondaries ?? []).length > 0;
}

function pinch(type: string) {
  return (view: Engagement, move: Move, stat: DamageStat): Adjustment | null => {
    if (move.type !== type || (stat !== 'atk' && stat !== 'spa')) return null;
    const attacker = attacking(view);
    return selfVitals(attacker).hp * 3 <= selfBuild(attacker).stats.hp ? chained(0x1800) : null;
  };
}

function flagged(flag: string, damageOrder: number, numerator: number): Participation {
  return {damageOrder, basePower: (_view, move) => (move.flags[flag as keyof Move['flags']] ? chained(numerator) : null)};
}

function typed(type: string, numerator: number): Participation {
  return {
    damageOrder: 5,
    modifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === type ? chained(numerator) : null),
  };
}

function toughened(stat: DamageStat, numerator: number, when: (view: Engagement) => boolean = () => true): Participation {
  return {damageOrder: 6, modifyStat: (view, _move, modified) => (modified === stat && when(view) ? chained(numerator) : null)};
}

function softensSuperEffective(): Participation {
  return {foeModifyDamage: (_view, _move, landing) => (landing.typeMod > 0 ? chained(0xc00) : null)};
}

function atFullHealth(view: Engagement): boolean {
  const target = defending(view);
  return selfVitals(target).hp >= selfBuild(target).stats.hp;
}

const SHIELDED: Participation = {foeModifyDamage: view => (atFullHealth(view) ? chained(0x800) : null)};

const NEUTRAL: {readonly [id: string]: Participation} = {
  noability: INERT,
  frisk: INERT,
  ballfetch: INERT,
  honeygather: INERT,
  levitate: governedBy('mechanics/scope'),
  earlybird: governedBy('mechanics/conditions'),
  naturalcure: {leaving: view => (selfVitals(view).status === null ? null : CURE)},
  regenerator: {leaving: view => heals(maxhp(selfBuild(view)) / 3)},
  magnetpull: {trapsFoe: view => selfVitals(defending(view)).types.includes('Steel')},
  arenatrap: {trapsFoe: view => grounded(defending(view))},
  shadowtag: {trapsFoe: view => !hasAbility(defending(view), SHADOW_TAG)},
  runaway: INERT,
  suctioncups: {anchors: 'holds'},
  teraformzero: awaiting('Stellar Tera'),
};

const SLOW_START = 'slowstart';

const SHADOW_TAG = 'shadowtag' as ID;

const PALAFIN = 'Palafin';

const PALAFIN_HERO = 'palafinhero' as ID;

function heroic(view: Scope): Residue | null {
  const species = selfBuild(view).species;
  if (species.baseSpecies !== PALAFIN || species.id === PALAFIN_HERO) return null;
  return {kind: 'forme', shift: {forme: PALAFIN_HERO, permanent: true, damage: 0}, state: null};
}

function gassedIn(view: Scope): null {
  for (const place of places(view.state)) {
    const vitals = vitalsAt(view.state, place);
    if (fainted(vitals)) continue;
    if (tablesOf(view.state).abilities[vitals.ability.id]?.holdsWeather !== undefined) refuse(`Neutralizing Gas comes in beside a primal weather's holder and ends the weather, which this does not model`);
    if (vitals.ability.id === SLOW_START) refuse(`Neutralizing Gas comes in and lifts Slow Start, which this does not model`);
  }
  return null;
}

function embodying(species: string, boosts: BoostTable): Participation {
  return {tracks: {embodied: null}, embodies: {species, boosts}};
}

function bringsWeather(id: string): Participation {
  return {startsWeather: () => id as ID};
}

function bringsTerrain(id: string): Participation {
  return {startsTerrain: () => id as ID};
}

const ELECTRIC_TERRAIN = 'electricterrain';

const ENGINE_BOOST = 5461;

function sunnyFor(view: Scope): boolean {
  const sky = skyOver(view);
  return sky !== null && SUN.includes(sky);
}

export const INTIMIDATE = 'intimidate' as ID;

export const COMATOSE = 'comatose' as ID;

export const MIRROR_ARMOR = 'mirrorarmor' as ID;

const UNMOVED_BY_INTIMIDATE: BlocksBoostHook = (_view, _move, stat, _stages, cause) => cause === INTIMIDATE && stat === 'atk';

const TRUANT = 'truant' as ID;

const TERRAIN_TYPES: {readonly [id: string]: TypeName} = {
  electricterrain: 'Electric',
  grassyterrain: 'Grass',
  mistyterrain: 'Fairy',
  psychicterrain: 'Psychic',
};

function settledTypes(view: Scope): readonly TypeName[] {
  const member = memberOf(view);
  const vitals = selfVitals(view);
  if (vitals.forme !== null && vitals.forme.permanent) return member.formes[vitals.forme.id]?.species.types ?? member.species.types;
  if (vitals.megaEvolved && member.mega !== null) return member.mega.species.types;
  return member.species.types;
}

function mimicked(view: Scope): readonly TypeName[] {
  const ground = terrain(view)?.id;
  const taken = ground === undefined ? undefined : TERRAIN_TYPES[ground];
  return taken === undefined ? settledTypes(view) : [taken];
}

function strongWeather(id: string): Participation {
  return {startsWeather: () => id as ID, holdsWeather: id as ID};
}

export const UNSHAKEABLE: Participation = {blocksBoost: (view, _move, _stat, stages) => stages < 0 && !selfDirected(view)};

function guards(guarded: BoostID): Participation {
  return {blocksBoost: (view, _move, stat, stages) => stat === guarded && stages < 0 && !selfDirected(view)};
}

const CLEAR_SIGHTED: Participation = {...guards('accuracy'), ignoresEvasion: () => true};

const SEES_GHOSTS: Participation = {ignoresImmunity: (_view, move) => move.type === 'Normal' || move.type === 'Fighting'};

function RETALIATES(stat: 'atk' | 'spa'): Participation {
  return {answersBoost: (view, _move, _boosted, stages) => (stages < 0 && acrossSides(view) ? {[stat]: 2} : null)};
}

function absorbing(type: string, absorption: (view: Engagement) => Absorption): Participation {
  return {absorbs: (view, move) => (move.type === type ? absorption(view) : null)};
}

const STEELED: BasePowerHook = (_view, move) => (move.type === 'Steel' ? chained(0x1800) : null);

const KEEPS_AWAKE: BlocksStatusHook = (_view, _move, status) => status === SLEEP;

const SOOTHED: readonly string[] = ['attract', 'disable', 'encore', 'healblock', 'taunt', 'torment'];

const SOOTHES: BlocksVolatileHook = (_view, _move, volatile) => SOOTHED.includes(volatile);

const KEEPS_ITS_TYPE: readonly string[] = ['judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball'];

const NORMALIZE_KEEPS: readonly string[] = [...KEEPS_ITS_TYPE, 'hiddenpower', 'struggle'];

const TYPE_CHANGER_BOOST = 4915;

const TERA_BLAST = 'terablast';

function teraBlasting(view: Scope, move: Move): boolean {
  return move.id === TERA_BLAST && selfVitals(view).terastallized !== null;
}

export function typeChangedBy(move: Move): string | undefined {
  return (move as unknown as {readonly typeChangedBy?: string}).typeChangedBy;
}

function changing(id: string, into: (view: Scope, move: Move) => TypeName | null): Participation {
  return {
    changesType: into,
    damageOrder: 23,
    basePower: (_view, move) => (typeChangedBy(move) === id ? chained(TYPE_CHANGER_BOOST) : null),
  };
}

function ating(id: string, type: TypeName): Participation {
  return changing(id, (view, move) => (move.type === 'Normal' && !KEEPS_ITS_TYPE.includes(move.id) && !teraBlasting(view, move) ? type : null));
}

const DOUBLES_SIDE = 2;

function movesLast(view: Engagement): boolean {
  const {state} = view;
  if ((state.active?.pending.length ?? 0) > 0) return false;
  const outside = knobsOf(state).unseenActs && state.build.gameType === 'doubles' && ([0, 1] as const).some(side => sideVitals(state, side).active.length < DOUBLES_SIDE);
  if (outside) refuse(`Analytic asks whether anything still moves, and in doubles a Pokemon outside the projection might`);
  return true;
}

const GENDERLESS = 'N';

function rivalled(view: Engagement): Adjustment | null {
  const mine = selfBuild(attacking(view)).gender;
  const theirs = selfBuild(defending(view)).gender;
  if (mine === GENDERLESS || theirs === GENDERLESS) return null;
  return mine === theirs ? chained(0x1400) : chained(0xc00);
}

const BEST_STAT_ORDER: readonly BoostID[] = ['atk', 'def', 'spa', 'spd', 'spe'];

function bestStat(view: Scope): BoostID {
  const stats = selfBuild(view).stats;
  let best: BoostID = 'atk';
  for (const stat of BEST_STAT_ORDER) if (stats[stat as keyof typeof stats] > stats[best as keyof typeof stats]) best = stat;
  return best;
}

function partneredByCharge(view: Engagement): boolean {
  const {state, attacker} = view;
  return places(state).some(
    held => held.side === attacker.side && !samePlace(held, attacker) && !fainted(vitalsAt(state, held)) && plusOrMinus(scope(state, held))
  );
}

const CHARGED: Participation = {damageOrder: 5, modifyStat: (view, _move, stat) => (stat === 'spa' && partneredByCharge(view) ? chained(0x1800) : null)};

function veiled(view: Engagement): boolean {
  return !selfDirected(view) && selfVitals(defending(view)).types.includes('Grass');
}

const VEILS_DROPS: BlocksBoostHook = (view, _move, _stat, stages) => stages < 0 && veiled(view);

const VEILS_STATUS: BlocksStatusHook = view => veiled(view);

const DRAWN_AS_NORMAL: readonly string[] = ['randomNormal', 'adjacentFoe'];

function drawing(type: string): Participation {
  return {
    redirects: (_view, _user, move) =>
      move.type === type && move.flags['pledgecombo'] !== 1 ? {priority: 0, aim: DRAWN_AS_NORMAL.includes(move.target) ? 'normal' : move.target} : null,
  };
}

function quarterHeal(view: Engagement): Absorption {
  return {kind: 'heal', amount: selfBuild(defending(view)).stats.hp / 4};
}

function raising(boosts: BoostTable): () => Absorption {
  return () => ({kind: 'boost', boosts});
}

function flagBlocks(flag: string): Participation {
  return {blocksMove: (_view, move) => move.flags[flag as keyof Move['flags']] === 1};
}

function freshlyIn(view: Engagement): boolean {
  return selfVitals(defending(view)).activeTurns === 0;
}

const BEST_STAT_ON_KNOCKOUT: Participation = {knocksOut: view => ({[bestStat(view)]: 1})};

export type Matchup = {
  readonly steps: number;
  readonly immune: boolean;
};

export function matchup(view: Engagement, move: Move): Matchup {
  if (move.type === '???') return {steps: 0, immune: false};
  const chart = view.state.build.gen.types.get(move.type);
  if (chart === undefined) refuse(`this generation has no type "${move.type}"`);
  const target = defending(view);
  if ((move.type as string) === 'Stellar' && selfVitals(target).terastallized !== null) return {steps: 1, immune: false};
  const negated = immunityNegated(target);
  const ground = move.type === 'Ground';
  let immune = ground && !grounded(target, negated);
  if (ground && weighedDown(target) && !underGravity(target) && selfVitals(target).types.includes('Flying')) return {steps: 0, immune};
  let steps = 0;
  for (const type of selfVitals(target).types) {
    const value = chart.effectiveness[type];
    if (value === 0 && !ground && !negated) immune = true;
    steps += stepsAgainst(view, move, type, value);
  }
  return {steps, immune};
}

export function stepsAgainst(view: Engagement, move: Move, type: TypeName, value: number): number {
  const charted = value === 2 ? 1 : value === 0.5 ? -1 : 0;
  const steps = movesOf(view.state).powers[move.id]?.typeSteps?.(view, type, charted) ?? charted;
  return windShelters(view, move, type, steps) ? 0 : steps;
}

function windShelters(view: Engagement, move: Move, type: string, steps: number): boolean {
  if (steps <= 0 || type !== 'Flying' || move.category === 'Status') return false;
  const sky = weather(defending(view))?.id;
  return sky !== undefined && tablesOf(view.state).conditions[sky]?.sheltersFlying === true;
}

function outlastsWonderGuard(view: Engagement, move: Move): boolean {
  const {steps, immune} = matchup(view, move);
  if (steps <= 0) return false;
  if (immune) refuse(`a super-effective hit passes Wonder Guard only if the attacker ignores an immunity, which this does not model`);
  return true;
}

const BREAKS_ABILITIES: Participation = {breaksAbilities: () => true};


const BLOCKS_WEATHER = (source: ID): Participation => ({blocksResidual: (_view, cause) => cause === source});

const FIELD_MOVES_HELD_BACK: readonly string[] = ['perishsong', 'flowershield', 'rototiller'];

function aimedAtSide(aimed: Target, side: number): boolean {
  return aimed.kind === 'slot' && aimed.place.side === side;
}

const HOLDS_BACK_PRIORITY: Participation = {
  forbidsFoeMove: (view, aimed, move, priority) => {
    if (priority <= 0 || move.target === 'foeSide') return false;
    if (move.target === 'all') return FIELD_MOVES_HELD_BACK.includes(move.id);
    return aimedAtSide(aimed, view.self.side);
  },
};

const HOLDS_ITS_AIM: Participation = {
  reshapes: (_view, move) => (move.target === 'scripted' || move.tracksTarget === true ? null : ({...move, tracksTarget: true} as Move)),
};

function withoutContact(move: Move): Move {
  const {contact: _dropped, ...flags} = move.flags;
  return {...move, flags} as Move;
}

const TYPE_LOCKED: readonly number[] = [493, 773];

function recoloredBy(view: Engagement, move: Move): TypeName | null {
  const target = defending(view);
  const vitals = selfVitals(target);
  if (fainted(vitals) || move.category === 'Status' || move.type === '???' || vitals.types.includes(move.type)) return null;
  if (vitals.terastallized !== null || TYPE_LOCKED.includes(selfBuild(target).species.num)) return null;
  return move.type;
}

const TERAPAGOS_TERASTAL = 'Terapagos-Terastal';

function shelled(view: Engagement, move: Move, typeMod: number): boolean {
  const target = defending(view);
  if (selfBuild(target).species.name !== TERAPAGOS_TERASTAL || move.category === 'Status' || move.id === STRUGGLE) return false;
  return typeMod >= 0 && selfVitals(target).hp >= maxhp(selfBuild(target));
}

const PERSISTENT_DURATIONS: {readonly [id: string]: number} = {
  gravity: 7,
  healblock: 7,
  magicroom: 7,
  safeguard: 7,
  tailwind: 6,
  trickroom: 7,
  wonderroom: 7,
};

const LEAVES_WHEN_HURT: Participation = {leavesWhenHurt: true};

const STICKY_BARB = 'stickybarb' as ID;

function heldOnto(view: Scope, taker: Participant | null): boolean {
  const vitals = selfVitals(view);
  if (fainted(vitals) || vitals.item?.id === STICKY_BARB) return false;
  return taker !== null && !samePlace(taker, view.self);
}

export const ABILITIES: Table = {
  ...NEUTRAL,
  scrappy: {...SEES_GHOSTS, blocksBoost: UNMOVED_BY_INTIMIDATE},
  guarddog: {anchors: 'holds', turnsBoost: (_view, stat, _stages, cause) => (cause === INTIMIDATE && stat === 'atk' ? {atk: 1} : null)},
  mirrorarmor: {reflectsBoost: (view, _stat, stages, cause) => stages < 0 && !selfDirected(view) && cause !== MIRROR_ARMOR},
  soulheart: {faintBoosts: {spa: 1}},
  liquidvoice: {changesType: (_view, move) => (move.flags['sound'] === 1 ? 'Water' : null)},
  comatose: {blocksStatus: () => true},
  poisonpuppeteer: {puppeteers: true},
  desolateland: strongWeather('desolateland'),
  primordialsea: strongWeather('primordialsea'),
  deltastream: strongWeather('deltastream'),
  truant: {
    loafs: true,
    prevents: view =>
      hasCondition(selfVitals(view).volatiles, TRUANT)
        ? {stops: ALWAYS, marks: {id: TRUANT, present: false}}
        : {stops: NEVER, marks: {id: TRUANT, present: true}},
  },
  unburden: {unburdens: true},
  klutz: {suppressesItem: true},
  mimicry: {terrainTypes: mimicked},
  trace: {traces: true},
  commander: {commands: true},
  sandstream: bringsWeather('sandstorm'),
  drizzle: bringsWeather('raindance'),
  drought: bringsWeather('sunnyday'),
  electricsurge: bringsTerrain('electricterrain'),
  grassysurge: bringsTerrain('grassyterrain'),
  mistysurge: bringsTerrain('mistyterrain'),
  psychicsurge: bringsTerrain('psychicterrain'),
  hadronengine: {
    ...bringsTerrain(ELECTRIC_TERRAIN),
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'spa' && terrain(attacking(view))?.id === ELECTRIC_TERRAIN ? chained(ENGINE_BOOST) : null),
  },
  orichalcumpulse: {
    ...bringsWeather('sunnyday'),
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'atk' && sunnyFor(attacking(view)) ? chained(ENGINE_BOOST) : null),
  },
  protosynthesis: {endsVolatile: 'protosynthesis' as ID, paradox: true},
  quarkdrive: {endsVolatile: 'quarkdrive' as ID, paradox: true},
  airlock: {suppressesWeather: true},
  cloudnine: {suppressesWeather: true},
  anticipation: {announces: true},
  forewarn: {announces: true},
  costar: {copiesAlly: true},
  curiousmedicine: {clearsAllies: true},
  hospitality: {hostsAllies: 1 / 4},
  screencleaner: {clearsScreens: ['reflect', 'lightscreen', 'auroraveil'] as ID[]},
  dauntlessshield: {entryBoost: {def: 1}, oncePerBattle: true},
  intrepidsword: {entryBoost: {atk: 1}, oncePerBattle: true},
  supersweetsyrup: {entryDrops: {evasion: -1}, oncePerBattle: true},
  download: {downloads: true},
  embodyaspectcornerstone: embodying('Ogerpon-Cornerstone-Tera', {def: 1}),
  embodyaspecthearthflame: embodying('Ogerpon-Hearthflame-Tera', {atk: 1}),
  embodyaspectteal: embodying('Ogerpon-Teal-Tera', {spe: 1}),
  embodyaspectwellspring: embodying('Ogerpon-Wellspring-Tera', {spd: 1}),
  intimidate: {entryDrops: {atk: -1}},
  neutralizinggas: {wakes: true, entering: gassedIn},
  innerfocus: {blocksVolatile: (_view, _move, volatile) => volatile === FLINCH, blocksBoost: UNMOVED_BY_INTIMIDATE},
  owntempo: {blocksVolatile: (_view, _move, volatile) => volatile === CONFUSION, cures: curing(CONFUSION), blocksBoost: UNMOVED_BY_INTIMIDATE},
  oblivious: {
    blocksBoost: UNMOVED_BY_INTIMIDATE,
    blocksMove: (_view, move) => OBLIVIOUS_TO.includes(move.id),
    blocksVolatile: (_view, _move, volatile) => volatile === ATTRACT,
    cures: curing(ATTRACT, TAUNT),
  },
  clearbody: UNSHAKEABLE,
  whitesmoke: UNSHAKEABLE,
  fullmetalbody: UNSHAKEABLE,
  hypercutter: guards('atk'),
  bigpecks: guards('def'),
  keeneye: CLEAR_SIGHTED,
  illuminate: CLEAR_SIGHTED,
  mindseye: {...CLEAR_SIGHTED, ...SEES_GHOSTS},
  contrary: {changesBoost: (_view, _move, _stat, stages) => -stages},
  simple: {changesBoost: (_view, _move, _stat, stages) => stages * 2},
  defiant: RETALIATES('atk'),
  competitive: RETALIATES('spa'),
  protean: {tracks: {protean: null}, shiftsType: 'protean'},
  libero: {tracks: {libero: null}, shiftsType: 'libero'},
  waterabsorb: absorbing('Water', quarterHeal),
  voltabsorb: absorbing('Electric', quarterHeal),
  eartheater: absorbing('Ground', quarterHeal),
  motordrive: absorbing('Electric', raising({spe: 1})),
  lightningrod: {...absorbing('Electric', raising({spa: 1})), ...drawing('Electric')},
  stormdrain: {...absorbing('Water', raising({spa: 1})), ...drawing('Water')},
  sapsipper: absorbing('Grass', raising({atk: 1})),
  battery: {damageOrder: 22, basePower: () => null, allyBasePower: (_view, move) => (move.category === 'Special' ? chained(5325) : null)},
  powerspot: {damageOrder: 22, basePower: () => null, allyBasePower: () => chained(5325)},
  steelyspirit: {damageOrder: 22, basePower: STEELED, allyBasePower: STEELED},
  sweetveil: {blocksStatus: KEEPS_AWAKE, allyBlocksStatus: KEEPS_AWAKE},
  aromaveil: {blocksVolatile: SOOTHES, allyBlocksVolatile: SOOTHES},
  flowergift: {
    reaches: 'ally',
    damageOrder: 3,
    modifyStat: (view, _move, stat) => {
      const holder = stat === 'atk' ? attacking(view) : defending(view);
      if ((stat !== 'atk' && stat !== 'spd') || memberOf(holder).species.baseSpecies !== 'Cherrim') return null;
      return sunnyFor(holder) ? chained(0x1800) : null;
    },
    weatherChanges: blooming,
    entryForme: view => {
      settledForme(view, 'Cherrim');
      return blooming(view);
    },
  },
  receiver: {inheritsAbility: true},
  powerofalchemy: {inheritsAbility: true},
  opportunist: {copiesBoosts: true, residual: () => null, answersBoost: () => null, entering: () => null},
  parentalbond: {bondsHits: true},
  swordofruin: {ruins: 'def'},
  beadsofruin: {ruins: 'spd'},
  tabletsofruin: {ruins: 'atk'},
  vesselofruin: {ruins: 'spa'},
  aerilate: ating('aerilate', 'Flying'),
  dragonize: ating('dragonize', 'Dragon'),
  galvanize: ating('galvanize', 'Electric'),
  pixilate: ating('pixilate', 'Fairy'),
  refrigerate: ating('refrigerate', 'Ice'),
  normalize: changing('normalize', (view, move) => (!NORMALIZE_KEEPS.includes(move.id) && !teraBlasting(view, move) ? 'Normal' : null)),
  megasol: {claimsWeather: true, weatherModifyDamage: (view, move, landing, damage) => tablesOf(view.state).conditions.sunnyday?.weatherModifyDamage?.(view, move, landing, damage) ?? null},
  plus: CHARGED,
  minus: CHARGED,
  symbiosis: {givesItem: () => true},
  flowerveil: {blocksBoost: VEILS_DROPS, allyBlocksBoost: VEILS_DROPS, blocksStatus: VEILS_STATUS, allyBlocksStatus: VEILS_STATUS},
  wellbakedbody: absorbing('Fire', raising({def: 2})),
  flashfire: {...absorbing('Fire', () => ({kind: 'volatile', id: FLASH_FIRE})), endsVolatile: FLASH_FIRE},
  bulletproof: flagBlocks('bullet'),
  soundproof: flagBlocks('sound'),
  mountaineer: {blocksMove: (view, move) => move.type === 'Rock' && freshlyIn(view), blocksResidual: (_view, source) => source === STEALTH_ROCK},
  goodasgold: {blocksMove: (_view, move) => move.category === 'Status'},
  telepathy: {blocksMove: (view, move) => !acrossSides(view) && move.category !== 'Status'},
  wonderguard: {blocksMove: (view, move) => move.category !== 'Status' && move.id !== STRUGGLE && !outlastsWonderGuard(view, move)},
  infiltrator: {infiltrates: true},
  serenegrace: {scalesSecondary: () => 2},
  synchronize: {reflectsStatus: (_view, status) => status !== SLEEP && status !== FREEZE},
  chlorophyll: {speed: inWeather(SUN)},
  swiftswim: {speed: inWeather(RAIN)},
  sandrush: {speed: inWeather(SAND), ...BLOCKS_WEATHER(SANDSTORM)},
  slushrush: {speed: inWeather(SNOW)},
  surgesurfer: {speed: view => (terrain(view)?.id === ('electricterrain' as ID) ? chained(0x2000) : null)},
  quickfeet: {speed: view => (selfVitals(view).status !== null ? chained(0x1800) : null)},
  galewings: {
    priority: (view, move, priority) => (move.type === 'Flying' && selfVitals(view).hp === selfBuild(view).stats.hp ? priority + 1 : priority),
  },
  triage: {priority: (_view, move, priority) => (move.flags['heal'] ? priority + 3 : priority)},
  stall: {fractionalPriority: () => ({value: -0.1, chance: ALWAYS})},
  stench: {addsSecondary: (_view, move) => (move.category === 'Status' ? null : {chance: 10, volatileStatus: FLINCH})},
  moldbreaker: BREAKS_ABILITIES,
  teravolt: BREAKS_ABILITIES,
  turboblaze: BREAKS_ABILITIES,
  myceliummight: {
    breaksAbilities: (_view, move) => move.category === 'Status',
    fractionalOrder: -1,
    fractionalPriority: (_view, move) => (move.category === 'Status' ? {value: -0.1, chance: ALWAYS} : null),
  },
  quickdraw: {
    fractionalOrder: -1,
    fractionalPriority: (_view, move) => (move.category === 'Status' ? null : {value: 0.1, chance: [3, 10]}),
  },
  prankster: {
    priority: (_view, move, priority) => (move.category === 'Status' ? priority + 1 : priority),
    turnsAway: (view, move) =>
      move.category === 'Status' && acrossSides(view) && typeBlocks(knobsOf(view.state), PRANKSTER, selfVitals(defending(view)).types),
  },
  compoundeyes: {accuracyOrder: -1, sourceAccuracy: () => chained(0x14cd)},
  hustle: {
    accuracyOrder: -1,
    sourceAccuracy: (_view, move) => (move.category === 'Physical' ? chained(0xccd) : null),
    damageOrder: 5,
    modifyStat: (_view, _move, stat, value) => (stat === 'atk' ? fixed(modify(value, 3, 2)) : null),
  },
  victorystar: {accuracyOrder: -1, sourceAccuracy: () => chained(0x119a), allyAccuracy: () => chained(0x119a)},
  sandveil: {accuracyOrder: -1, accuracy: evasiveInWeather(SAND), ...BLOCKS_WEATHER(SANDSTORM)},
  snowcloak: {accuracyOrder: -1, accuracy: evasiveInWeather(SNOW), ...BLOCKS_WEATHER(HAIL)},
  tangledfeet: {accuracyOrder: -1, accuracy: view => (hasCondition(selfVitals(defending(view)).volatiles, CONFUSION) ? chained(0x800) : null)},
  wonderskin: {accuracyOrder: 10, accuracy: (_view, move) => (move.category === 'Status' ? fixed(50) : null)},
  pressure: {deductPP: view => (view.attacker.side === view.target.side ? null : 1)},
  noguard: {neverMisses: () => true},
  unaware: {ignoresBoosts: () => true},
  superluck: {critRatio: (_view, _move, ratio) => ratio + 1},
  merciless: {critRatio: (view, _move, ratio) => (POISONED.includes(selfVitals(defending(view)).status?.id ?? ('' as ID)) ? 5 : ratio)},
  battlearmor: {blocksCrit: () => true},
  shellarmor: {blocksCrit: () => true},
  technician: {damageOrder: 30, basePower: (_view, _move, power) => (power <= 60 ? chained(0x1800) : null)},
  ironfist: {damageOrder: 23, basePower: (_view, move) => (move.flags['punch'] ? chained(0x1333) : null)},
  sheerforce: {
    damageOrder: 21,
    basePower: (_view, move) => (hasSecondaries(move) || move.hasSheerForceBoost === true ? chained(0x14cd) : null),
    suppressesBacklash: (_view, move) => hasSecondaries(move),
    suppressesSecondary: (_view, move) => hasSecondaries(move),
  },
  hugepower: {damageOrder: 5, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(0x2000) : null)},
  guts: {damageOrder: 5, modifyStat: (view, _move, stat) => (stat === 'atk' && selfVitals(attacking(view)).status !== null ? chained(0x1800) : null)},
  overgrow: {damageOrder: 5, modifyStat: pinch('Grass')},
  blaze: {damageOrder: 5, modifyStat: pinch('Fire')},
  torrent: {damageOrder: 5, modifyStat: pinch('Water')},
  swarm: {damageOrder: 5, modifyStat: pinch('Bug')},
  thickfat: {
    damageOrder: 6,
    foeModifyStat: (_view, move, stat) =>
      (stat === 'atk' || stat === 'spa') && (move.type === 'Ice' || move.type === 'Fire') ? chained(0x800) : null,
  },
  multiscale: SHIELDED,
  shadowshield: SHIELDED,
  megalauncher: flagged('pulse', 19, 0x1800),
  strongjaw: flagged('bite', 19, 0x1800),
  sharpness: flagged('slicing', 19, 0x1800),
  toughclaws: flagged('contact', 21, 0x14cd),
  punkrock: {
    ...flagged('sound', 7, 0x14cd),
    foeModifyDamage: (_view, move) => (move.flags['sound'] ? chained(0x800) : null),
  },
  reckless: {damageOrder: 23, basePower: (_view, move) => (move.recoil !== undefined || move.hasCrashDamage ? chained(0x1333) : null)},
  flareboost: {
    damageOrder: 19,
    basePower: (view, move) => (selfVitals(attacking(view)).status?.id === BURN && move.category === 'Special' ? chained(0x1800) : null),
  },
  toxicboost: strongerPoisoned(0x1800),
  sandforce: {
    damageOrder: 21,
    basePower: (view, move) =>
      weather(attacking(view))?.id === SANDSTORM && ['Rock', 'Ground', 'Steel'].includes(move.type) ? chained(0x14cd) : null,
    ...BLOCKS_WEATHER(SANDSTORM),
  },
  rockypayload: typed('Rock', 0x1800),
  steelworker: typed('Steel', 0x1800),
  dragonsmaw: typed('Dragon', 0x1800),
  firemane: typed('Fire', 0x1800),
  transistor: typed('Electric', 0x14cd),
  purepower: {damageOrder: 5, modifyStat: (_v, _m, stat) => (stat === 'atk' ? chained(0x2000) : null)},
  defeatist: {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => {
      const attacker = attacking(view);
      return (stat === 'atk' || stat === 'spa') && selfVitals(attacker).hp * 2 <= selfBuild(attacker).stats.hp ? chained(0x800) : null;
    },
  },
  furcoat: toughened('def', 0x2000),
  marvelscale: toughened('def', 0x1800, view => selfVitals(defending(view)).status !== null),
  grasspelt: toughened('def', 0x1800, view => terrain(defending(view))?.id === ('grassyterrain' as ID)),
  tintedlens: {modifyDamage: (_view, _move, landing) => (landing.typeMod < 0 ? chained(0x2000) : null)},
  sniper: {modifyDamage: (_view, _move, landing) => (landing.crit ? chained(0x1800) : null)},
  neuroforce: {modifyDamage: (_view, _move, landing) => (landing.typeMod > 0 ? chained(0x1400) : null)},
  filter: softensSuperEffective(),
  solidrock: softensSuperEffective(),
  prismarmor: softensSuperEffective(),
  fluffy: {
    foeModifyDamage: (_view, move) => {
      const burns = move.type === 'Fire';
      const soft = makesContact(move);
      if (burns === soft) return null;
      return burns ? chained(0x2000) : chained(0x800);
    },
  },
  auraguard: {foeModifyDamage: (_view, move) => (makesContact(move) ? chained(0x800) : null)},
  icescales: {foeModifyDamage: (_view, move) => (move.category === 'Special' ? chained(0x800) : null)},
  waterbubble: {
    damageOrder: 5,
    modifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === 'Water' ? chained(0x2000) : null),
    foeModifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === 'Fire' ? chained(0x800) : null),
    ...immuneTo(BURN),
  },
  immunity: immuneTo(POISON, TOXIC),
  pastelveil: {...immuneTo(POISON, TOXIC), allyBlocksStatus: (_view, _move, status) => status === POISON || status === TOXIC, curesOnEntry: [POISON, TOXIC]},
  insomnia: immuneTo(SLEEP),
  vitalspirit: immuneTo(SLEEP),
  limber: immuneTo(PARALYSIS),
  waterveil: immuneTo(BURN),
  magmaarmor: immuneTo(FREEZE),
  leafguard: {blocksStatus: view => sunnyFor(defending(view))},
  icebody: {
    weathered: (view, active) => (SNOW.includes(active) ? heals(selfBuild(view).stats.hp / 16) : null),
    ...BLOCKS_WEATHER(HAIL),
  },
  raindish: {weathered: (view, active) => (skyOver(view) === active && RAIN.includes(active) ? heals(selfBuild(view).stats.hp / 16) : null)},
  dryskin: {
    ...absorbing('Water', quarterHeal),
    damageOrder: 17,
    foeBasePower: (_view, move) => (move.type === 'Fire' ? chained(0x1400) : null),
    weathered: (view, active) => {
      if (skyOver(view) !== active) return null;
      if (RAIN.includes(active)) return heals(selfBuild(view).stats.hp / 8);
      return SUN.includes(active) ? damages(selfBuild(view).stats.hp / 8) : null;
    },
  },
  solarpower: {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'spa' && sunnyFor(attacking(view)) ? chained(0x1800) : null),
    weathered: (view, active) => (skyOver(view) === active && SUN.includes(active) ? damages(selfBuild(view).stats.hp / 8) : null),
  },
  poisonheal: {
    convertsResidual: (view, source) => (POISONED.includes(source) ? selfBuild(view).stats.hp / 8 : null),
    damageTaken: () => null,
    blocksBacklash: () => false,
  },
  hydration: {residual: view => (selfVitals(view).status !== null && RAIN.includes(skyOver(view) ?? ('' as ID)) ? CURE : null)},
  speedboost: {residual: view => (selfVitals(view).activeTurns > 0 ? raises({spe: 1}) : null)},
  shedskin: {residual: view => (selfVitals(view).status !== null ? perhaps(SHED_SKIN, CURE) : null)},
  healer: {
    residual: view => inSequence(standingAround(view, 'allies').filter(ally => vitalsAt(view.state, ally).status !== null).map(ally => onto(ally, perhaps(HEALER, CURE)))),
  },
  baddreams: {
    residual: view =>
      inSequence(
        standingAround(view, 'foes')
          .filter(foe => vitalsAt(view.state, foe).status?.id === SLEEP || hasAbility(scope(view.state, foe), COMATOSE))
          .map(foe => onto(foe, damages(maxhp(buildAt(view.state, foe)) / 8)))
      ),
  },
  moody: {residual: view => moodSwing(selfVitals(view).boosts)},
  harvest: {
    residual: view => {
      const vitals = selfVitals(view);
      if (vitals.item !== null || vitals.lastItem?.isBerry !== true) return null;
      const regrown = recovers(view.self);
      return SUN.includes(weather(view)?.id ?? ('' as ID)) ? regrown : perhaps(HARVEST, regrown);
    },
  },
  pickup: {
    residual: view => {
      if (selfVitals(view).item !== null) return null;
      const spent = places(view.state).filter(place => {
        const vitals = vitalsAt(view.state, place);
        return !samePlace(place, view.self) && !fainted(vitals) && vitals.lastItem !== null && vitals.usedItemThisTurn;
      });
      return sampled(spent.map(recovers));
    },
  },
  cudchew: {chews: true, residual: view => (selfVitals(view).chewing === null ? null : CHEW)},
  cheekpouch: {ate: view => heals(maxhp(selfBuild(view)) / 3)},
  liquidooze: {oozes: true},
  purifyingsalt: {
    blocksStatus: () => true,
    damageOrder: 6,
    foeModifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === 'Ghost' ? chained(0x800) : null),
  },
  friendguard: {foeModifyDamage: () => null, allyFoeModifyDamage: () => chained(0xc00)},
  adaptability: {modifySTAB: (view, move, stab) => (selfVitals(attacking(view)).types.includes(move.type) ? (stab === 2 ? 2.25 : 2) : null)},
  roughskin: {damagingHitOrder: 1, damagingHit: barbed(8)},
  ironbarbs: {damagingHitOrder: 1, damagingHit: barbed(8)},
  aftermath: {
    damagingHitOrder: 1,
    damagingHit: (view, move) =>
      makesContact(move) && selfVitals(defending(view)).hp === 0 && !dampened(view)
        ? {kind: 'hurt', amount: selfBuild(attacking(view)).stats.hp / 4}
        : null,
  },
  shielddust: {shieldsSecondary: () => true},
  pickpocket: {stealsWhenHit: (view, move) => makesContact(move) && !selfDirected(view)},
  magician: {stealsOnHit: (_view, move) => move.category !== 'Status' && move.id !== FLING},
  snowwarning: {startsWeather: view => knobsOf(view.state).snowWarning},
  moxie: {knocksOut: () => ({atk: 1})},
  unnerve: {forbidsEating: () => true},
  beastboost: BEST_STAT_ON_KNOCKOUT,
  eelevate: BEST_STAT_ON_KNOCKOUT,
  analytic: {damageOrder: 21, basePower: view => (movesLast(view) ? chained(5325) : null)},
  rivalry: {damageOrder: 24, basePower: view => rivalled(view)},
  stakeout: {
    damageOrder: 5,
    modifyStat: (view, _move, stat) => ((stat === 'atk' || stat === 'spa') && selfVitals(defending(view)).activeTurns === 0 ? chained(0x2000) : null),
  },
  chillingneigh: {knocksOut: () => ({atk: 1})},
  grimneigh: {knocksOut: () => ({spa: 1})},
  asoneglastrier: {forbidsEating: () => true, knocksOut: () => ({atk: 1})},
  asonespectrier: {forbidsEating: () => true, knocksOut: () => ({spa: 1})},
  gluttony: awaiting('quarter-health berries'),
  unseenfist: {
    piercesProtect: (view, move) => (makesContact(move) ? knobsOf(view.state).unseenFist : null),
  },
  piercingdrill: {piercesProtect: (_view, move) => (makesContact(move) ? 'quarter' : null)},
  poisontouch: {
    sourceDamagingHit: (view, move) =>
      makesContact(move) && !hasAbility(defending(view), SHIELD_DUST) ? {kind: 'inflict', afflictions: [{status: POISON, chance: THIRTY}]} : null,
  },
  toxicchain: {
    sourceDamagingHit: view => (hasAbility(defending(view), SHIELD_DUST) ? null : {kind: 'inflict', afflictions: [{status: TOXIC, chance: THIRTY}]}),
  },
  sandspit: {damagingHit: () => ({kind: 'weather', id: SANDSTORM})},
  seedsower: {damagingHit: () => ({kind: 'terrain', id: GRASSY_TERRAIN})},
  toxicdebris: {damagingHit: (_view, move) => (move.category === 'Physical' ? {kind: 'layer', id: TOXIC_SPIKES, most: 2} : null)},
  mummy: spreadsOnContact(MUMMY),
  lingeringaroma: spreadsOnContact(LINGERING_AROMA),
  wanderingspirit: {damagingHit: (_view, move) => (makesContact(move) ? {kind: 'swapAbilities'} : null)},
  rattled: {
    ...retaliatesWith({spe: 1}, typedAs('Dark', 'Bug', 'Ghost')),
    answersBoost: (_view, _move, stat, _stages, cause) => (cause === INTIMIDATE && stat === 'atk' ? {spe: 1} : null),
  },
  cursedbody: {damagingHit: curses},
  perishbody: {damagingHit: perishes},
  disguise: DISGUISE,
  iceface: ICE_FACE,
  gulpmissile: GULP_MISSILE,
  heatproof: {
    damageOrder: 6,
    foeModifyStat: (_view, move, stat) => ((stat === 'atk' || stat === 'spa') && move.type === 'Fire' ? chained(0x800) : null),
    scalesResidual: (_view, source) => (source === BURN ? 1 / 2 : null),
    damageTaken: () => null,
    blocksBacklash: () => false,
  },
  overcoat: {
    blocksMove: (view, move) => move.flags['powder'] === 1 && !selfDirected(view),
    blocksResidual: (_view, source) => source === SANDSTORM || source === HAIL,
  },
  windrider: {
    absorbs: (view, move) => (move.flags['wind'] === 1 && !selfDirected(view) ? {kind: 'boost', boosts: {atk: 1}} : null),
    sideStarted: (_view, started) => (started === TAILWIND ? {kind: 'boost', boosts: {atk: 1}} : null),
  },
  damp: {dampens: true, damageTaken: () => null, blocksResidual: () => false, blocksBacklash: () => false},
  darkaura: aura('Dark'),
  fairyaura: aura('Fairy'),
  aurabreak: {breaksAuras: true},
  angerpoint: {critTaken: () => ({atk: 12})},
  berserk: halfway({spa: 1}, true),
  angershell: halfway({atk: 1, spa: 1, spe: 1, def: -1, spd: -1}, false),
  ripen: {
    ripens: true,
    damageOrder: -1,
    foeModifyDamage: () => null,
    changesBoost: () => null,
    blocksResidual: () => false,
    blocksBacklash: () => false,
  },
  magicbounce: {bounces: () => true},
  rebound: {bounces: freshlyIn},
  illusion: INERT,
  schooling: {
    residual: forming(schooled),
    entryForme: view => {
      settledForme(view, 'Wishiwashi');
      return schooled(view);
    },
  },
  shieldsdown: {
    residual: forming(shielded),
    entryForme: view => {
      settledForme(view, 'Minior');
      return shielded(view);
    },
    blocksStatus: view => meteor(defending(view)),
    blocksVolatile: (view, _move, volatile) => volatile === 'yawn' && meteor(defending(view)),
  },
  zenmode: {
    endsVolatile: ZEN_MODE,
    residual: forming(zen),
    entryForme: view => {
      settledForme(view, 'Darmanitan');
      return zen(view);
    },
  },
  powerconstruct: {
    residual: forming(constructed),
    entryForme: view => {
      if (constructed(view) !== null) refuse(`${selfBuild(view).species.name} at half health or less would already be Zygarde-Complete`);
      return null;
    },
  },
  hungerswitch: {residual: forming(hungry)},
  forecast: {
    weatherChanges: forecast,
    entryForme: view => {
      settledForme(view, 'Castform');
      return forecast(view);
    },
  },
  stancechange: {stance: stanced},
  zerotohero: {leaving: heroic, entering: () => null},
  terashift: {
    entryForme: view => {
      if (selfBuild(view).species.id === 'terapagos') refuse('Terapagos becomes Terapagos-Terastal as it enters; name that forme instead');
      return null;
    },
  },
  gorillatactics: {
    tracks: {choiceLock: ''},
    locksAbility: true,
    damageOrder: 1,
    modifyStat: (_view, _move, stat) => (stat === 'atk' ? chained(0x1800) : null),
    disables: gorillaLocked,
    prevents: (view, move) => (gorillaLocked(view, move) ? {stops: ALWAYS} : null),
  },
  slowstart: {
    tracks: {counter: 5},
    damageOrder: 5,
    modifyStat: (view, _move, stat) => (stat === 'atk' && slowed(attacking(view)) ? chained(0x800) : null),
    speed: view => (slowed(view) ? chained(0x800) : null),
    residual: view => {
      const counter = selfVitals(view).abilityState['counter'];
      if (selfVitals(view).activeTurns === 0 || typeof counter !== 'number' || counter <= 0) return null;
      return {kind: 'track', changes: {counter: counter > 1 ? counter - 1 : null}, state: null};
    },
  },
  supremeoverlord: {
    tracks: {fallen: null},
    damageOrder: 21,
    basePower: view => {
      const power = overlordPower(attacking(view));
      return power === null ? null : chained(power);
    },
  },
  battlebond: {
    tracks: {bondTriggered: null},
    outlasting: ['bondTriggered'],
    knocksOut: view => {
      const vitals = selfVitals(view);
      return selfBuild(view).species.id === BONDED && vitals.abilityState['bondTriggered'] !== true ? {atk: 1, spa: 1, spe: 1} : null;
    },
    knocksOutMarks: {bondTriggered: true},
    declares: (view, move) => {
      if (selfBuild(attacking(view)).species.id === ASH && move.id === 'watershuriken') {
        refuse('Greninja-Ash throws three Water Shuriken, a past-generation forme this does not model');
      }
      return null;
    },
  },
  cutecharm: {damagingHit: (_view, move) => (makesContact(move) ? {kind: 'foeVolatile', id: ATTRACT, chance: THIRTY} : null)},
  electromorphosis: {damagingHitOrder: 1, damagingHit: () => ({kind: 'volatile', id: CHARGE})},
  windpower: {
    damagingHitOrder: 1,
    damagingHit: (_view, move) => (move.flags['wind'] === 1 ? {kind: 'volatile', id: CHARGE} : null),
    sideStarted: (_view, started) => (started === TAILWIND ? {kind: 'volatile', id: CHARGE} : null),
  },
  innardsout: {
    damagingHitOrder: 1,
    damagingHit: (view, move, damage) => {
      if (selfVitals(defending(view)).hp > 0) return null;
      if (move.multihit !== undefined || hasAbility(attacking(view), PARENTAL_BOND)) {
        refuse(`Innards Out after the multi-hit move "${move.name}" adds up every hit, which this does not keep`);
      }
      return {kind: 'hurt', amount: damage};
    },
  },
  static: contactStatus({status: PARALYSIS, chance: THIRTY}),
  flamebody: contactStatus({status: BURN, chance: THIRTY}),
  poisonpoint: contactStatus({status: POISON, chance: THIRTY}),
  effectspore: {
    damagingHit: (view, move) =>
      makesContact(move) && !powderProof(attacking(view))
        ? {
            kind: 'inflict',
            afflictions: [
              {status: SLEEP, chance: [11, 100]},
              {status: PARALYSIS, chance: [10, 100]},
              {status: POISON, chance: [9, 100]},
            ],
          }
        : null,
  },
  justified: retaliatesWith({atk: 1}, typedAs('Dark')),
  stamina: retaliatesWith({def: 1}, () => true),
  weakarmor: retaliatesWith({def: -1, spe: 2}, move => move.category === 'Physical'),
  watercompaction: retaliatesWith({def: 2}, typedAs('Water')),
  steamengine: retaliatesWith({spe: 6}, typedAs('Water', 'Fire')),
  thermalexchange: {...retaliatesWith({atk: 1}, typedAs('Fire')), ...immuneTo(BURN)},
  gooey: SLOWS_ON_CONTACT,
  tanglinghair: SLOWS_ON_CONTACT,
  cottondown: {damagingHit: () => ({kind: 'foeBoost', boosts: {spe: -1}})},
  sturdy: {hitOrder: -30, blocksMove: (_view, move) => move.ohko !== undefined, damageTaken: endures(false), blocksBacklash: () => false, blocksResidual: () => false},
  magicguard: {damageTaken: () => null, blocksBacklash: () => true, blocksResidual: () => true},
  rockhead: {damageTaken: () => null, blocksBacklash: (_view, _move, cause) => cause === 'recoil', blocksResidual: () => false},
  skilllink: {
    declares: (_view, _move, declared) => {
      const multihit = Array.isArray(declared.multihit) ? declared.multihit[1] : declared.multihit;
      return multihit === declared.multihit && !declared.multiaccuracy ? null : {multihit, multiaccuracy: false};
    },
  },
  armortail: HOLDS_BACK_PRIORITY,
  queenlymajesty: HOLDS_BACK_PRIORITY,
  dazzling: HOLDS_BACK_PRIORITY,
  stalwart: HOLDS_ITS_AIM,
  propellertail: HOLDS_ITS_AIM,
  longreach: {reshapes: (_view, move) => (makesContact(move) ? withoutContact(move) : null)},
  stickyhold: {keepsItem: heldOnto},
  corrosion: {corrodes: true},
  spicyspray: {damagingHit: () => ({kind: 'inflict', afflictions: [{status: BURN, chance: ALWAYS}]})},
  steadfast: {flinchBoost: {spe: 1}},
  colorchange: {recolors: recoloredBy},
  heavymetal: {weighs: (_view, weight) => weight * 2},
  lightmetal: {weighs: (_view, weight) => Math.trunc(weight / 2)},
  terashell: {shells: shelled},
  dancer: {dances: true},
  persistent: {lengthens: (_view, set) => PERSISTENT_DURATIONS[set] ?? null},
  imposter: {transformsOnEntry: true},
  multitype: {typedBy: {species: 'Arceus', field: 'onPlate'}},
  rkssystem: {typedBy: {species: 'Silvally', field: 'onMemory'}},
  emergencyexit: LEAVES_WHEN_HURT,
  wimpout: LEAVES_WHEN_HURT,
};
