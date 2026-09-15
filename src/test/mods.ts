import type {Data, Dex as DexInterface} from '@pkmn/data';
import {Generation, Generations} from '@pkmn/data';
import type {ModData} from '@pkmn/dex';
import {Dex, toID} from '@pkmn/dex';
import type {ModData as SimModData} from '@pkmn/sim';
import {Dex as SimDex} from '@pkmn/sim';

export function modded(id: string, data: object, exists: (data: Data) => boolean = Generations.DEFAULT_EXISTS): Generation {
  SimDex.mod(toID(id), data as unknown as SimModData);
  return new Generation(Dex.mod(toID(id), data as ModData) as unknown as DexInterface, exists);
}
