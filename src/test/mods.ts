import type {Data, Generation} from '@pkmn/data';
import {Generations} from '@pkmn/data';
import {Dex, toID} from '@pkmn/dex';
import type {ModData as SimModData} from '@pkmn/sim';
import {Dex as SimDex} from '@pkmn/sim';
import {moddedGeneration} from '../spec/generation';
import {registerMod} from './oracle/cache';

export function modded(id: string, data: object, exists: (data: Data) => boolean = Generations.DEFAULT_EXISTS): Generation {
  registerMod(id, data);
  SimDex.mod(toID(id), data as unknown as SimModData);
  return moddedGeneration(Dex, id, data, exists);
}
