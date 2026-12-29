import type {Generation, Item, Move, Specie} from '@pkmn/data';
import {consultedBy, consultedIn, engagement, scope} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {buildAt, dragging, fainted, slotAt, vitalsAt, withVitalsAt} from '../state';
import {unburdened} from './unburden';

type Fields = {readonly [field: string]: unknown};

const UNRULED: readonly string[] = ['mail'];

const NUMBER_LOCKED: readonly string[] = ['adamantcrystal', 'lustrousglobe', 'griseouscore', 'rustedsword', 'rustedshield'];

const HOLDER_LOCKED: {readonly [id: string]: string} = {
  cornerstonemask: 'Ogerpon',
  hearthflamemask: 'Ogerpon',
  wellspringmask: 'Ogerpon',
  redorb: 'Groudon',
  blueorb: 'Kyogre',
  zygardite: 'Zygarde',
};

const FORME_NAMED_STONES: readonly string[] = ['floettite', 'magearnite', 'meowsticite', 'tatsugirinite'];

const PARADOX = 'Paradox';

function lockedNumber(gen: Generation, item: Item): number | null {
  const fields = item as unknown as Fields;
  const signature = fields['onPlate'] ?? fields['onDrive'] ?? fields['onMemory'];
  if (signature === undefined && !NUMBER_LOCKED.includes(item.id)) return null;
  const owner = (fields['forcedForme'] as string | undefined) ?? (fields['itemUser'] as readonly string[] | undefined)?.[0];
  const species = owner === undefined ? undefined : gen.species.get(owner);
  if (species === undefined) refuse(`the item "${item.name}" names no species to read its lock from`);
  return species.num;
}

export function takeable(gen: Generation, item: Item, holder: Specie, taker: Specie | null): boolean {
  if (UNRULED.includes(item.id)) refuse(`whether "${item.name}" can be taken depends on the move taking it, which this does not model`);
  if ((item as unknown as Fields)['zMove'] !== undefined) return false;
  const locked = HOLDER_LOCKED[item.id];
  if (locked !== undefined) return holder.baseSpecies !== locked;
  const stone = (item as unknown as Fields)['megaStone'] as {readonly [base: string]: string} | undefined;
  if (stone !== undefined) {
    if (FORME_NAMED_STONES.includes(item.id)) return stone[holder.name] === undefined && !Object.values(stone).includes(holder.name);
    return stone[holder.baseSpecies] === undefined;
  }
  const number = lockedNumber(gen, item);
  if (number !== null) return holder.num !== number && taker?.num !== number;
  if (item.id === 'boosterenergy') return !holder.tags.includes(PARADOX);
  return true;
}

function keptBy(battle: Battle, from: Participant, taker: Participant | null): boolean {
  const view = scope(battle, from);
  return consultedBy(view, 'take').some(({entry}) => entry.keepsItem?.(view, taker) ?? false);
}

export function taken(held: Battle, from: Participant, to: Participant, taker: Participant | null = to): Battle {
  const item = vitalsAt(held, from).item;
  if (item === null || fainted(vitalsAt(held, to)) || vitalsAt(held, to).item !== null) return held;
  if (keptBy(held, from, taker)) return held;
  const battle = unburdened(held, from);
  if (!takeable(battle.build.gen, item, buildAt(battle, from).species, taker === null ? null : buildAt(battle, taker).species)) return battle;
  const emptied = withVitalsAt(battle, from, {...vitalsAt(battle, from), item: null});
  return withVitalsAt(emptied, to, {...vitalsAt(emptied, to), item});
}

export function emptied(battle: Battle, from: Participant, taker: Participant): Battle {
  const {item} = vitalsAt(battle, from);
  if (item === null || keptBy(battle, from, taker)) return battle;
  if (!takeable(battle.build.gen, item, buildAt(battle, from).species, buildAt(battle, taker).species)) return battle;
  const loosed = unburdened(battle, from);
  return withVitalsAt(loosed, from, {...vitalsAt(loosed, from), item: null});
}

export function suppressedBy(battle: Battle, place: Participant, move: Move): boolean {
  const view = scope(battle, place);
  return consultedBy(view, 'self').some(({entry}) => entry.suppressesBacklash?.(view, move) ?? false);
}

export function pickpocketed(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (suppressedBy(battle, place, move) || dragging(battle, slotAt(battle, target))) return battle;
  const view = engagement(battle, place, target);
  const steals = consultedIn(view, 'damagingHit').some(({role, entry}) => role === 'target' && (entry.stealsWhenHit?.(view, move) ?? false));
  return steals ? taken(battle, place, target) : battle;
}

export function pilfered(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  if (suppressedBy(battle, place, move) || vitalsAt(battle, place).item !== null) return battle;
  const view = engagement(battle, place, target);
  const steals = consultedBy(scope(battle, place), 'self').some(({entry}) => entry.stealsOnHit?.(view, move) ?? false);
  return steals ? taken(battle, target, place) : battle;
}
