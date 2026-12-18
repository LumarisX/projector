import {SIGNATURES, STACKS, TABLES, entryFor, onlyLogs, participatesIn, sitesOf, tablesIn, type Stack} from '../test/census';
import {gen} from '../test/dex';
import {CONSULTED} from './consult';
import {declaredHooks} from './fields';
import {HOOKS, type Hook, type Participation} from './hooks';
import {ITEMS} from './items';
import {resolve} from '../spec';
import {participant} from '../state';
import {executeMove} from '../turn';

const ATTACKER = participant(0, 0);

const CANNOT_BE_REACHED: {readonly [entry: string]: {readonly hooks: readonly Hook[]; readonly by: () => readonly string[]}} = {
  'ability "liquidooze"': {hooks: ['residual'], by: () => ['leechseed', 'strengthsap']},
  'ability "illusion"': {hooks: ['damagingHit', 'end'], by: () => ['transform']},
};

const ONLY_ONE_SOURCE: {readonly [entry: string]: {readonly hooks: readonly Hook[]; readonly why: string}} = {
  'ability "mountaineer"': {hooks: ['self'], why: 'its onDamage refuses only Stealth Rock, which arrives as a residual, never backlash'},
};

function readsAbility(kind: string, id: string, ability: string): boolean {
  const entry = entryFor(kind, id) as {readonly [name: string]: unknown} | undefined;
  return Object.values(entry ?? {}).some(handler => typeof handler === 'function' && String(handler).includes(`'${ability}'`));
}

const READ_BY_ITEMS: {readonly [entry: string]: {readonly ability: string; readonly hooks: readonly Hook[]}} = {
  'ability "gluttony"': {ability: 'gluttony', hooks: ['hit', 'residual', 'self', 'start']},
};

const KEPT_TO_ITS_HOLDER: {readonly [entry: string]: string} = {
  'ability "magnetpull"': 'traps, and nothing switches within a turn',
  'ability "arenatrap"': 'traps, and nothing switches within a turn',
  'ability "shadowtag"': 'traps, and nothing switches within a turn',
  'ability "noguard"': 'answers only a move used by or aimed at its holder',
  'ability "unaware"': 'answers only a move used by or aimed at its holder',
  'ability "unnerve"': 'is read off every standing foe wherever eating is asked',
  'ability "asoneglastrier"': 'carries Unnerve, which is read off every standing foe wherever eating is asked',
  'ability "asonespectrier"': 'carries Unnerve, which is read off every standing foe wherever eating is asked',
  'ability "sapsipper"': "answers an ally's Grass move aimed at its side, and the only such moves aim at the party, which targeting refuses",
  'condition "reflect"': 'is consulted as the target side condition',
  'condition "lightscreen"': 'is consulted as the target side condition',
  'condition "auroraveil"': 'is consulted as the target side condition',
};

const REACHING = /^on(Ally|Any|Foe)/;

const REDIRECTING = /RedirectTarget(Priority)?$/;

const ALLIED = new Set(SIGNATURES.allied.flatMap(signature => signature.names));

const SWITCHING_IN = 'onAnySwitchIn';

const COPYING = /^on(FoeAfterBoost|AnyAfterMove|AnyAfterMega|AnyAfterTerastallization)$/;

function accountedFor(participation: Participation, name: string): boolean {
  const declared = declaredHooks(participation);
  if (declared.includes('redirect') && REDIRECTING.test(name)) return true;
  if (declared.includes('copy') && COPYING.test(name)) return true;
  if (declared.includes('inherit') && name === 'onAllyFaint') return true;
  if (participation.ruins !== undefined && /^onAnyModify(Atk|Def|SpA|SpD)$/.test(name)) return true;
  if (participation.fieldBasePower !== undefined && /^onAnyBasePower(Priority)?$/.test(name)) return true;
  if (participation.breaksAuras === true && name === 'onAnyTryPrimaryHit') return true;
  if (participation.dampens === true && /^onAny(Damage|TryMove)$/.test(name)) return true;
  if (participation.bounces !== undefined && name === 'onAllyTryHitSide') return true;
  if (participation.faintBoosts !== undefined && /^onAnyFaint(Priority)?$/.test(name)) return true;
  if (participation.holdsWeather !== undefined && name === 'onAnySetWeather') return true;
  if (participation.puppeteers === true && name === 'onAnyAfterSetStatus') return true;
  if (participation.forbidsFoeMove !== undefined && name === 'onFoeTryMove') return true;
  if (participation.ejectsWhenLowered === true && /^onAny(SwitchIn|AfterMega|AfterMove)$/.test(name.replace(/Priority$/, ''))) return true;
  if (declared.includes('allied') && ALLIED.has(name.replace(/Priority$/, ''))) return true;
  return name.replace(/Priority$/, '') === SWITCHING_IN;
}

function reachingHandlers(kind: string, id: string): readonly string[] {
  const entry = entryFor(kind, id) as {readonly [name: string]: unknown} | undefined;
  return Object.keys(entry ?? {}).filter(name => REACHING.test(name) && !onlyLogs(entry?.[name]));
}

function reachesPastItsHolder(kind: string, id: string): boolean {
  return reachingHandlers(kind, id).length > 0;
}

function undeclaredReach(): readonly string[] {
  const offenders: string[] = [];
  for (const {kind, table} of TABLES) {
    for (const [id, participation] of Object.entries(table)) {
      const named = `${kind} "${id}"`;
      if (participation.reaches !== undefined || KEPT_TO_ITS_HOLDER[named] !== undefined) continue;
      if (reachingHandlers(kind, id).some(name => !accountedFor(participation, name))) offenders.push(named);
    }
  }
  return offenders.sort();
}

function refuses(move: string): boolean {
  try {
    executeMove(
      resolve({
        gen,
        p1: {team: {species: 'Dragapult', level: 50}, action: move},
        p2: {team: {species: 'Blissey', level: 50}, action: 'Splash'},
      }),
      ATTACKER
    );
    return false;
  } catch {
    return true;
  }
}

function inertButShouldNotBe(hook: Hook, stack: Stack): readonly string[] {
  const signature = SIGNATURES[hook];
  const reached = CONSULTED[hook].flatMap(consultation => consultation.sites);
  const offenders: string[] = [];
  for (const {kind, table} of tablesIn(stack)) {
    for (const [id, participation] of Object.entries(table)) {
      if (declaredHooks(participation).includes(hook)) continue;
      if (hook === 'enter' && kind === 'ability' && declaredHooks(participation).includes('start')) continue;
      if (participation.unreviewed?.includes(hook) ?? false) continue;
      if (!sitesOf(kind, id, stack).some(site => reached.includes(site))) continue;
      const entry = entryFor(kind, id, stack);
      const named = `${kind} "${id}"`;
      if (CANNOT_BE_REACHED[named]?.hooks.includes(hook) ?? false) continue;
      if (READ_BY_ITEMS[named]?.hooks.includes(hook) ?? false) continue;
      if (ONLY_ONE_SOURCE[named]?.hooks.includes(hook) ?? false) continue;
      if (entry !== undefined && participatesIn(entry, signature)) offenders.push(named);
    }
  }
  return offenders.sort();
}

describe('nothing in the tables is called inert for a hook the dex says it participates in', () => {
  it('finds the handlers it is scanning for, so a silent miss is not mistaken for a clean sweep', () => {
    expect(participatesIn(entryFor('ability', 'compoundeyes')!, SIGNATURES.accuracy)).toBe(true);
    expect(participatesIn(entryFor('ability', 'superluck')!, SIGNATURES.crit)).toBe(true);
    expect(participatesIn(entryFor('ability', 'chlorophyll')!, SIGNATURES.speed)).toBe(true);
    expect(participatesIn(entryFor('item', 'loadeddice')!, SIGNATURES.hits)).toBe(true);
    expect(participatesIn(entryFor('ability', 'sandstream')!, SIGNATURES.start)).toBe(true);
    expect(participatesIn(entryFor('ability', 'scrappy')!, SIGNATURES.immunity)).toBe(true);
    expect(participatesIn(entryFor('ability', 'mindseye')!, SIGNATURES.immunity)).toBe(true);
    expect(participatesIn(entryFor('item', 'ringtarget')!, SIGNATURES.immunity)).toBe(true);
    expect(participatesIn(entryFor('ability', 'lightningrod')!, SIGNATURES.redirect)).toBe(true);
    expect(participatesIn(entryFor('condition', 'followme')!, SIGNATURES.redirect)).toBe(true);
    expect(participatesIn(entryFor('ability', 'friendguard')!, SIGNATURES.allied)).toBe(true);
    expect(participatesIn(entryFor('ability', 'pastelveil')!, SIGNATURES.allied)).toBe(true);
    expect(participatesIn(entryFor('condition', 'charge')!, SIGNATURES.self)).toBe(true);
    expect(participatesIn(entryFor('ability', 'windpower')!, SIGNATURES.start)).toBe(true);
  });

  it('does not mistake an unrelated handler of the same name for participation', () => {
    expect(participatesIn(entryFor('ability', 'sheerforce')!, SIGNATURES.hits)).toBe(false);
  });

  it('does not mistake a handler that only writes to the log for one that changes the battle', () => {
    expect(participatesIn(entryFor('ability', 'pressure')!, SIGNATURES.start)).toBe(false);
    expect(participatesIn(entryFor('ability', 'moldbreaker')!, SIGNATURES.start)).toBe(false);
    expect(participatesIn(entryFor('ability', 'owntempo')!, SIGNATURES.hit)).toBe(false);
  });

  it('reads a handler as only logging when nothing but a guarded log line is left', () => {
    const owntempo = entryFor('ability', 'owntempo') as {readonly [name: string]: unknown};
    const oblivious = entryFor('ability', 'oblivious') as {readonly [name: string]: unknown};
    expect(onlyLogs(owntempo['onHit'])).toBe(true);
    expect(onlyLogs(owntempo['onTryAddVolatile'])).toBe(false);
    expect(onlyLogs(oblivious['onTryHit'])).toBe(false);
    expect(onlyLogs((entryFor('ability', 'flashfire') as {readonly [name: string]: unknown})['onEnd'])).toBe(false);
    expect(onlyLogs((entryFor('ability', 'swordofruin') as {readonly [name: string]: unknown})['onStart'])).toBe(true);
  });

  it('skips an entry only at a site its hook is never consulted from', () => {
    expect(participatesIn(entryFor('condition', 'confusion')!, SIGNATURES.start)).toBe(true);
    expect(sitesOf('condition', 'confusion').some(site => CONSULTED.start.some(consultation => consultation.sites.includes(site)))).toBe(false);
  });

  for (const stack of STACKS) {
    for (const hook of HOOKS) {
      it(`has no entry silently inert for ${hook} under ${stack.name}`, () => {
        expect(inertButShouldNotBe(hook, stack)).toEqual([]);
      });
    }
  }

  it('exempts an entry only while every move that would reach it is itself refused', () => {
    for (const [named, {by}] of Object.entries(CANNOT_BE_REACHED)) {
      const reachable = by().filter(move => !refuses(move));
      expect([named, reachable]).toEqual([named, []]);
    }
  });

  it('exempts an ability whose flag only items read only while no supported item reads it', () => {
    for (const [named, {ability}] of Object.entries(READ_BY_ITEMS)) {
      const readers = Object.keys(ITEMS).filter(id => readsAbility('item', id, ability));
      expect([named, readers]).toEqual([named, []]);
    }
  });

  it('finds the items that read such a flag, so a gate that never opens is not mistaken for one that is shut', () => {
    expect(readsAbility('item', 'figyberry', 'gluttony')).toBe(true);
    expect(readsAbility('item', 'sitrusberry', 'gluttony')).toBe(false);
  });

  it('declares every entry whose handlers reach a Pokemon other than its holder', () => {
    expect(undeclaredReach()).toEqual([]);
  });

  it('finds handlers that reach past their holder, so a clean sweep is not an empty one', () => {
    expect(reachesPastItsHolder('ability', 'friendguard')).toBe(true);
    expect(reachesPastItsHolder('ability', 'pressure')).toBe(false);
  });

  it('finds the moves the exemptions are gated on, so an empty gate is not mistaken for a closed one', () => {
    for (const [named, {by}] of Object.entries(CANNOT_BE_REACHED)) {
      expect([named, by().length > 0]).toEqual([named, true]);
    }
  });
});
