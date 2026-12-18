import type {Battle} from '@pkmn/sim';
import {PARTNER_CHOICE, buildBattle, partnered, type OracleScenario, type SecondaryRolls} from './scenario';
import {ScriptedRng, installScriptedRng, type Decision, type TiePolicy} from './rng';
import {snapshotBattle, snapshotKey, type BattleSnapshot} from './snapshot';
import {ONE, add, equals, multiply, reduce, toNumber, type Rational} from '../../probability';

export {ONE, add, equals, multiply, reduce, toNumber, type Rational};

export function pathWeight(decisions: readonly Decision[]): Rational {
  let weight = ONE;
  for (const decision of decisions) {
    weight = multiply(weight, {
      numerator: BigInt(decision.outcome.numerator),
      denominator: BigInt(decision.outcome.denominator),
    });
  }
  return weight;
}

function withPartnerChoice(scenario: OracleScenario, side: 'p1' | 'p2', choice: string): string {
  return partnered(scenario, side) ? `${choice}, ${PARTNER_CHOICE}` : choice;
}

const MOST_MID_TURN_REQUESTS = 8;

type Requested = {readonly forceSwitch?: readonly boolean[]};

function midTurnAnswer(battle: Battle, scenario: OracleScenario, side: 0 | 1): string {
  const request = battle.sides[side]!.activeRequest as Requested | null;
  const flagged = request?.forceSwitch;
  if (flagged === undefined) return '';
  return flagged
    .map((asked, slot) => {
      if (!asked) return 'pass';
      const name = scenario.replacements?.[side]?.[slot] ?? null;
      if (name === null) throw new Error(`oracle: the sim asks side ${side + 1} to replace slot ${slot + 1} mid-turn, and the scenario declares nobody`);
      return `switch ${name}`;
    })
    .join(', ');
}

function answerMidTurnSwitches(battle: Battle, scenario: OracleScenario): void {
  for (let asked = 0; battle.requestState === 'switch' && battle.queue.list.length > 0 && !battle.ended; asked++) {
    if (asked >= MOST_MID_TURN_REQUESTS) throw new Error('oracle: the sim kept asking for mid-turn switches');
    battle.makeChoices(midTurnAnswer(battle, scenario, 0), midTurnAnswer(battle, scenario, 1));
  }
}

export type TurnRun = {
  readonly snapshot: BattleSnapshot;
  readonly decisions: readonly Decision[];
  readonly weight: Rational;
  readonly protocol: readonly string[];
};

export function runTurn(scenario: OracleScenario, path: readonly number[] = [], ties: TiePolicy = 'branch', rolls: SecondaryRolls = 'grouped'): TurnRun {
  const battle = buildBattle(scenario, rolls);
  const rng = new ScriptedRng(path);
  installScriptedRng(battle, rng, ties);
  const [p1, p2] = scenario.choices;
  battle.makeChoices(withPartnerChoice(scenario, 'p1', p1), withPartnerChoice(scenario, 'p2', p2));
  answerMidTurnSwitches(battle, scenario);
  if (rng.unconsumed > 0) {
    throw new Error(`oracle: ${rng.unconsumed} of ${path.length} scripted decisions were never reached`);
  }
  return {
    snapshot: snapshotBattle(battle),
    decisions: rng.decisions,
    weight: pathWeight(rng.decisions),
    protocol: [...battle.log],
  };
}

export type OracleOutcome = {
  readonly key: string;
  readonly snapshot: BattleSnapshot;
  readonly probability: Rational;
  readonly paths: number;
};

export type OracleDistribution = {
  readonly outcomes: readonly OracleOutcome[];
  readonly leaves: number;
  readonly runs: number;
  readonly ties: TiePolicy;
};

export type EnumerateOptions = {
  readonly maxRuns?: number;
  readonly ties?: TiePolicy;
  readonly rolls?: SecondaryRolls;
};

export function enumerateTurn(scenario: OracleScenario, options: EnumerateOptions = {}): OracleDistribution {
  const maxRuns = options.maxRuns ?? 50_000;
  const ties = options.ties ?? 'branch';
  const rolls = options.rolls ?? 'grouped';
  const merged = new Map<string, {snapshot: BattleSnapshot; probability: Rational; paths: number}>();
  let runs = 0;
  let leaves = 0;

  const explore = (prefix: readonly number[]): void => {
    runs++;
    if (runs > maxRuns) throw new Error(`oracle: enumeration exceeded ${maxRuns} runs`);
    const run = runTurn(scenario, prefix, ties, rolls);
    const frontier = run.decisions[prefix.length];
    if (frontier === undefined) {
      leaves++;
      const key = snapshotKey(run.snapshot);
      const existing = merged.get(key);
      if (existing) {
        existing.probability = add(existing.probability, run.weight);
        existing.paths++;
      } else {
        merged.set(key, {snapshot: run.snapshot, probability: run.weight, paths: 1});
      }
      return;
    }
    for (let option = 0; option < frontier.options; option++) {
      explore([...prefix, option]);
    }
  };

  explore([]);

  const outcomes = [...merged.entries()]
    .map(([key, value]) => ({
      key,
      snapshot: value.snapshot,
      probability: value.probability,
      paths: value.paths,
    }))
    .sort((a, b) => {
      const delta = toNumber(b.probability) - toNumber(a.probability);
      return delta !== 0 ? delta : a.key < b.key ? -1 : 1;
    });

  return {outcomes, leaves, runs, ties};
}

export function totalProbability(distribution: OracleDistribution): Rational {
  let total: Rational = {numerator: 0n, denominator: 1n};
  for (const outcome of distribution.outcomes) total = add(total, outcome.probability);
  return total;
}
