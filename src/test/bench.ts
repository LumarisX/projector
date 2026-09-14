import {Generations, type Dex as DexInterface} from '@pkmn/data';
import {Dex} from '@pkmn/dex';
import type {BattleSpec, PokemonSpec} from '../spec';
import {resolve} from '../spec';
import type {Battle} from '../state';
import {participant, vitalsAt, vitalsKey, withHp, withVitalsAt} from '../state';
import {executeMove} from '../turn';

const gen = new Generations(Dex as unknown as DexInterface).get(9);

const ATTACKER = participant(0, 0);

const DEFENDER = participant(1, 0);

const BENCH = ['Blissey', 'Garchomp', 'Dragapult', 'Corviknight', 'Toxapex', 'Gholdengo'];

function team(size: number, lead: string): readonly PokemonSpec[] {
  const members: PokemonSpec[] = [{species: lead}];
  for (const species of BENCH) {
    if (members.length >= size) break;
    if (species !== lead) members.push({species});
  }
  return members;
}

function spec(size: number, attacker: string, move: string, defender: string): BattleSpec {
  return {
    gen,
    p1: {team: team(size, attacker), action: move},
    p2: {team: team(size, defender), action: 'Splash'},
  };
}

type Scenario = {
  readonly name: string;
  readonly size: number;
  readonly battle: Battle;
};

function scenario(name: string, size: number, attacker: string, move: string, defender: string): Scenario {
  return {name, size, battle: resolve(spec(size, attacker, move, defender))};
}

const SCENARIOS: readonly Scenario[] = [
  scenario('single hit', 1, 'Garchomp', 'Earthquake', 'Blissey'),
  scenario('single hit', 6, 'Garchomp', 'Earthquake', 'Blissey'),
  scenario('multi hit', 1, 'Cloyster', 'Icicle Spear', 'Blissey'),
  scenario('multi hit', 6, 'Cloyster', 'Icicle Spear', 'Blissey'),
  scenario('multi hit + boosts', 1, 'Garchomp', 'Scale Shot', 'Blissey'),
  scenario('multi hit + boosts', 6, 'Garchomp', 'Scale Shot', 'Blissey'),
];

function timed(runs: number, run: () => void): number {
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const started = performance.now();
    run();
    best = Math.min(best, performance.now() - started);
  }
  return best;
}

function pad(value: string, width: number): string {
  return value.padEnd(width);
}

function align(value: string, width: number): string {
  return value.padStart(width);
}

const WARMUP = 3;

const RUNS = 9;

function projection(): void {
  console.log('\nexecuteMove\n');
  console.log(`${pad('scenario', 22)}${align('team', 6)}${align('best ms', 10)}${align('outcomes', 10)}${align('key chars', 11)}`);
  for (const {name, size, battle} of SCENARIOS) {
    for (let i = 0; i < WARMUP; i++) executeMove(battle, ATTACKER);
    const elapsed = timed(RUNS, () => void executeMove(battle, ATTACKER));
    const outcomes = executeMove(battle, ATTACKER).outcomes.size;
    const width = vitalsKey(battle.vitals).length;
    console.log(
      `${pad(name, 22)}${align(`${size}v${size}`, 6)}${align(elapsed.toFixed(1), 10)}${align(String(outcomes), 10)}${align(String(width), 11)}`
    );
  }
}

const KEY_RUNS = 20_000;

function keys(): void {
  console.log('\nvitalsKey over a reused pool of derived vitals (memo hit path)\n');
  console.log(`${pad('team', 8)}${align('chars', 8)}${align('best ms', 10)}${align('ns/key', 10)}`);
  for (const size of [1, 6]) {
    const battle = resolve(spec(size, 'Garchomp', 'Earthquake', 'Blissey'));
    const cap = vitalsAt(battle, DEFENDER).hp;
    const derived: Battle[] = [];
    for (let i = 0; i < 64; i++) {
      const vitals = withHp(vitalsAt(battle, DEFENDER), cap - (i % cap));
      derived.push({...battle, ...withVitalsAt(battle, DEFENDER, vitals)});
    }
    const run = (): void => {
      for (let i = 0; i < KEY_RUNS; i++) vitalsKey(derived[i % derived.length]!.vitals);
    };
    for (let i = 0; i < WARMUP; i++) run();
    const elapsed = timed(RUNS, run);
    const width = vitalsKey(battle.vitals).length;
    console.log(
      `${pad(`${size}v${size}`, 8)}${align(String(width), 8)}${align(elapsed.toFixed(1), 10)}${align(((elapsed * 1e6) / KEY_RUNS).toFixed(0), 10)}`
    );
  }
}

test('bench', () => {
  projection();
  keys();
}, 600_000);
