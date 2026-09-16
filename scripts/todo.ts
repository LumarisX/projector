import {ABILITIES} from '../src/mechanics/abilities';
import {HOOKS} from '../src/mechanics/hooks';
import {unreviewedEntries, unsupportedAbilities} from '../src/test/census';
import {coverageGaps} from '../src/test/scenarios';

const gaps = unsupportedAbilities();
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

const held = unreviewedEntries();

const label = (entry: (typeof held)[number]): string => `${entry.kind} ${entry.id}`;
const widest = held.reduce((width, entry) => Math.max(width, label(entry).length), 0) + 2;

console.log(`supported, but refusing the hooks it has not been reviewed for (${held.length})`);
for (const entry of held) console.log(`  ${label(entry).padEnd(widest)}${entry.hooks.join(', ')}`);
console.log('');

const unsettled = coverageGaps();

console.log(`supported, but with no differential scenario that settles it (${unsettled.length})`);
for (const gap of unsettled) console.log(`  ${`${gap.kind} ${gap.id}`.padEnd(widest)}${gap.standing} — ${gap.why}`);
console.log('');
