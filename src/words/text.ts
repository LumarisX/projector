import {compare, ONE, toNumber, type Rational} from '../probability';
import {samePlace, type Participant} from '../state';
import {placeKey, type Factor, type StrikeExplained} from './explain';

function share(amount: number, whole: number): string {
  return String(Math.floor((amount / whole) * 1000) / 10);
}

function called(factor: Factor): string {
  return factor.kind === 'boost' ? `${factor.stages > 0 ? '+' : ''}${factor.stages} ${factor.name}` : factor.name;
}

function odds(chance: Rational): string {
  if (compare(chance, ONE) === 0) return '';
  const percent = toNumber(chance) * 100;
  if (percent < 1) return '<1% ';
  if (percent > 99) return '>99% ';
  return `${Math.round(percent)}% `;
}

function ending({knockout, within}: StrikeExplained): string {
  if (knockout === null) return `no KO in ${within}`;
  return `${odds(knockout.chance)}${knockout.uses === 1 ? 'OHKO' : `${knockout.uses}HKO`}`;
}

export function strikeInWords(explained: StrikeExplained): string {
  const {attacker, defender, place, target, move, answers, least, most, hp, maxhp, crits, factors, names} = explained;
  const own = ({holder}: Factor, at: Participant): boolean => holder !== null && samePlace(holder, at);
  const fighter = (at: Participant, name: string): string => [...factors.filter(factor => own(factor, at)).map(called), name].join(' ');
  const around = factors
    .filter(factor => !own(factor, place) && !own(factor, target))
    .map(factor => (factor.holder === null ? called(factor) : `${names.get(placeKey(factor.holder))} ${called(factor)}`));
  const used = `${move}${answers === null ? '' : ` after ${answers}`}`;
  const left = hp < maxhp ? ` at ${share(hp, maxhp)}% HP` : '';
  const field = around.length === 0 ? '' : ` (${around.join(', ')})`;
  const fight = `${fighter(place, attacker)} ${used} vs. ${fighter(target, defender)}${left}${field}`;
  if (most === 0) return `${fight}: no damage`;
  const [low, high] = [share(least, maxhp), share(most, maxhp)];
  return `${fight}: ${low === high ? low : `${low} - ${high}`}%, ${ending(explained)}${crits ? ', crits included' : ''}`;
}
