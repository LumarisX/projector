import {AWAITED, HOOKS} from '../src/mechanics/hooks';
import {mechanicsOf} from '../src/spec/mechanics';
import {CALLING, MODELLED_HANDLERS, RANDOM_RESOLUTION, RETARGETING, SCRIPTED, SELF_DAMAGING} from '../src/turn/variant';
import {STACKS, unreviewedEntries, unsupportedAbilities} from '../src/test/census';
import {coverageGaps} from '../src/test/scenarios';

const STACK_FLAG = '--stack=';

const asked = process.argv.find(arg => arg.startsWith(STACK_FLAG))?.slice(STACK_FLAG.length) ?? 'gen9';
const stack = STACKS.find(candidate => candidate.layers.join(',') === asked);
if (stack === undefined) {
  console.log(`no census stack "${asked}"; known: ${STACKS.map(candidate => candidate.layers.join(',')).join(' | ')}`);
  process.exit(1);
}
const {tables, moves} = mechanicsOf(stack.layers);
const ABILITIES = tables.abilities;
const ITEMS = tables.items;
const CONDITIONS = tables.conditions;
const PERFORMED = moves.performed;

console.log('');
console.log(`stack ${stack.layers.join(' + ')} (${stack.name})`);

const gaps = unsupportedAbilities(stack);
const participating = gaps.filter(gap => gap.hooks.length > 0);
const quiet = gaps.filter(gap => gap.hooks.length === 0);

function column(text: string): string {
  return text.padEnd(20);
}

console.log('');
console.log('ability coverage');
console.log(`  supported       ${Object.keys(ABILITIES).length}`);
console.log(`  unsupported     ${gaps.length}`);
console.log(`    needs a hook    ${participating.length}`);
console.log(`    no handler      ${quiet.length}`);
console.log('');

for (const hook of HOOKS) {
  const wanted = participating.filter(gap => gap.hooks.includes(hook));
  if (wanted.length === 0) continue;
  console.log(`${hook} (${wanted.length})`);
  for (const gap of wanted) {
    const also = gap.hooks.filter(other => other !== hook);
    console.log(`  ${column(gap.id)}${gap.name}${also.length > 0 ? `  (also ${also.join(', ')})` : ''}`);
  }
  console.log('');
}

if (process.argv.includes('--all')) {
  console.log(`no modeled handler, so likely inert — confirm, then add to NEUTRAL (${quiet.length})`);
  for (const gap of quiet) console.log(`  ${column(gap.id)}${gap.name}`);
} else {
  console.log(`run with --all to list the ${quiet.length} with no modeled handler`);
}
console.log('');

const quietTables = [
  {kind: 'ability', table: ABILITIES},
  {kind: 'item', table: ITEMS},
  {kind: 'condition', table: CONDITIONS},
] as const;

const marked = quietTables.flatMap(({kind, table}) => Object.entries(table).map(([id, entry]) => ({kind, id, entry})));

const governed = marked.filter(({entry}) => entry.governedBy !== undefined);

console.log(`supported, with their effect read in an engine step rather than a hook (${governed.length})`);
for (const {kind, id, entry} of governed) console.log(`  ${`${kind} ${id}`.padEnd(28)}${entry.governedBy}`);
console.log('');

for (const awaited of AWAITED) {
  const waiting = marked.filter(({entry}) => entry.awaits === awaited);
  if (waiting.length === 0) continue;
  console.log(`supported as inert until ${awaited} (${waiting.length})`);
  for (const {kind, id} of waiting) console.log(`  ${kind} ${id}`);
  console.log('');
}

console.log('move coverage');
console.log(`  performed by hand        ${Object.keys(PERFORMED).length}`);
console.log(`  handlers read elsewhere  ${MODELLED_HANDLERS.length - Object.keys(PERFORMED).length}`);
console.log(`  refused, stripped        ${SCRIPTED.length}`);
console.log(`  refused, self-damaging   ${SELF_DAMAGING.length}`);
console.log(`  refused, random          ${RANDOM_RESOLUTION.length}`);
console.log(`  refused, retargeting     ${RETARGETING.length}`);
console.log(`  refused, calling         ${CALLING.length}`);
console.log('');

const held = unreviewedEntries(stack);

const label = (entry: (typeof held)[number]): string => `${entry.kind} ${entry.id}`;
const widest = held.reduce((width, entry) => Math.max(width, label(entry).length), 0) + 2;

console.log(`supported, but refusing the hooks it has not been reviewed for (${held.length})`);
for (const entry of held) console.log(`  ${label(entry).padEnd(widest)}${entry.hooks.join(', ')}`);
console.log('');

const unsettled = coverageGaps();

console.log(`supported, but with no differential scenario that settles it (${unsettled.length})`);
const gapWidth = unsettled.reduce((width, gap) => Math.max(width, `${gap.kind} ${gap.id}`.length), 0) + 2;
for (const gap of unsettled) console.log(`  ${`${gap.kind} ${gap.id}`.padEnd(gapWidth)}${gap.standing} — ${gap.why}`);
console.log('');
