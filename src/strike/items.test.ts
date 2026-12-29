import {Dex as SimDex} from '@pkmn/sim';
import {ITEMS} from '../mechanics';
import {SIGNATURES, participatesIn} from '../test/census';
import {BESIDE_A_STRIKE, IDLE, STRIKE_ITEMS} from './items';

const sim = SimDex.forGen(9);

type Fields = {readonly [name: string]: unknown};

function itemOf(id: string): Fields {
  const item = sim.items.get(id);
  expect([id, item.exists]).toEqual([id, true]);
  return item as unknown as Fields;
}

function handlers(id: string): readonly string[] {
  const item = itemOf(id);
  return Object.keys(item)
    .filter(name => /^on[A-Z]/.test(name) && typeof item[name] === 'function')
    .sort();
}

const ONLY_FLUNG_OR_ORDERED: readonly string[] = ['onEat', 'onFractionalPriority'];

const TOUCHES_A_STRIKE = ['damage', 'hit', 'crit', 'hits', 'type', 'weight', 'immunity', 'breaks'] as const;

describe('what the strike layer says an item does not do is read off the sim', () => {
  it('repeats nothing the engine already has an entry for', () => {
    expect(Object.keys(STRIKE_ITEMS).filter(id => ITEMS[id] !== undefined)).toEqual([]);
  });

  it('calls an item idle only when nothing but keeping hold of it is handled', () => {
    expect(IDLE.filter(id => handlers(id).some(name => name !== 'onTakeItem'))).toEqual([]);
  });

  it('calls an item idle only when no plain field of it is an event either', () => {
    const events = IDLE.flatMap(id =>
      Object.keys(itemOf(id))
        .filter(name => /^on(?!Plate|Drive|Memory|TakeItem)[A-Z]/.test(name) && !ONLY_FLUNG_OR_ORDERED.includes(name))
        .map(name => `${id} ${name}`)
    );
    expect(events).toEqual([]);
  });

  it('sets an item beside the strike only when none of its handlers reach the hit', () => {
    const reaching = BESIDE_A_STRIKE.flatMap(id =>
      TOUCHES_A_STRIKE.filter(hook => participatesIn(itemOf(id), SIGNATURES[hook])).map(hook => `${id} ${hook}`)
    );
    expect(reaching).toEqual(['safetygoggles hit']);
  });
});
