import type {Data, Dex as DexInterface, Generation} from '@pkmn/data';
import {Generations} from '@pkmn/data';
import {Dex as StockDex} from '@pkmn/dex';

export const DEX = StockDex as unknown as DexInterface;

export function generations(exists?: (data: Data) => boolean): Generations {
  return new Generations(DEX, exists);
}

export const gen: Generation = generations().get(9);
