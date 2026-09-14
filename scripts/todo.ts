import {ABILITIES} from '../src/mechanics/abilities';
import {HOOKS} from '../src/mechanics/hooks';
import {unsupportedAbilities} from '../src/test/census';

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
