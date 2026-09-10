import {ABILITIES} from './abilities';
import {CONDITIONS} from './conditions';
import {participation, type Hook, type Participation} from './hooks';
import {ITEMS} from './items';
import {pseudoWeather, selfVitals, terrain, weather, type Scope} from './scope';

export function borneBy(view: Scope, hook: Hook): readonly Participation[] {
  const vitals = selfVitals(view);
  const consulted: Participation[] = [participation(ABILITIES, 'ability', vitals.ability.id, hook)];
  if (vitals.item !== null) consulted.push(participation(ITEMS, 'item', vitals.item.id, hook));
  if (vitals.status !== null) consulted.push(participation(CONDITIONS, 'status', vitals.status.id, hook));
  for (const volatile of vitals.volatiles) consulted.push(participation(CONDITIONS, 'volatile', volatile.id, hook));
  return consulted;
}

export function onField(view: Scope, hook: Hook): readonly Participation[] {
  const consulted: Participation[] = [];
  const sky = weather(view);
  if (sky !== null) consulted.push(participation(CONDITIONS, 'weather', sky.id, hook));
  const ground = terrain(view);
  if (ground !== null) consulted.push(participation(CONDITIONS, 'terrain', ground.id, hook));
  for (const condition of pseudoWeather(view)) consulted.push(participation(CONDITIONS, 'field condition', condition.id, hook));
  return consulted;
}
