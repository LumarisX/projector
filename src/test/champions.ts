import type {Generation} from '@pkmn/data';
import * as Champions from '@pkmn/mods/champions';
import {modded} from './mods';

export const CHAMPIONS_MOD = 'champions';

export const championsGen: Generation = modded(CHAMPIONS_MOD, Champions);
