import type {Data, Dex, ID} from '@pkmn/data';
import {Generation, Generations, toID} from '@pkmn/data';

export type ModdableDex = {
  mod(id: ID, data: object): unknown;
};

export function moddedGeneration(dex: ModdableDex, id: string, data: object, exists: (data: Data) => boolean = Generations.DEFAULT_EXISTS): Generation {
  return new Generation(dex.mod(toID(id), data) as Dex, exists);
}
