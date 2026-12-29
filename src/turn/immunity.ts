import type {Move} from '@pkmn/data';
import {consultedIn, defending, grounded, immunityNegated, selfVitals} from '../mechanics';
import type {Engagement} from '../mechanics';
import {refuse} from '../refuse';

type Declared = {readonly [key: string]: unknown};

function declaredIgnoring(move: Move): boolean {
  const ignores = (move as unknown as Declared)['ignoreImmunity'] ?? move.category === 'Status';
  if (ignores === true) return true;
  return typeof ignores === 'object' && ignores !== null && (ignores as Declared)[move.type] === true;
}

export function immunityIgnored(view: Engagement, move: Move): boolean {
  if (declaredIgnoring(move)) return true;
  return consultedIn(view, 'immunity').some(({entry}) => entry.ignoresImmunity?.(view, move) ?? false);
}

export function immuneByType(view: Engagement, move: Move): boolean {
  if (immunityIgnored(view, move) || move.type === '???') return false;
  const negated = immunityNegated(defending(view));
  if (move.type === 'Ground') return !grounded(defending(view), negated);
  if (negated) return false;
  const chart = view.state.build.gen.types.get(move.type);
  if (chart === undefined) refuse(`this generation has no type "${move.type}"`);
  return selfVitals(defending(view)).types.some(type => chart.effectiveness[type] === 0);
}
