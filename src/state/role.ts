export type FieldRole<T> =
  {readonly role: 'keyed'; readonly encode: (value: T) => string} | {readonly role: 'invariant'} | {readonly role: 'telemetry'};

export type Classification<T> = {readonly [K in keyof T]-?: FieldRole<T[K]>};

export const INVARIANT = {role: 'invariant'} as const;

export const TELEMETRY = {role: 'telemetry'} as const;

export function keyed<T>(encode: (value: T) => string): FieldRole<T> {
  return {role: 'keyed', encode};
}

export function keyEncoder<T extends object>(classification: Classification<T>): (value: T) => string {
  const fields: {name: string; encode: (value: unknown) => string}[] = [];
  for (const name of Object.keys(classification).sort()) {
    const field = classification[name as keyof T];
    if (field.role !== 'keyed') continue;
    fields.push({name, encode: field.encode as (value: unknown) => string});
  }
  return value => fields.map(field => `${field.name}:${field.encode((value as {[key: string]: unknown})[field.name])}`).join('|');
}

export function keyedFields<T extends object>(classification: Classification<T>): readonly string[] {
  return Object.keys(classification)
    .filter(name => classification[name as keyof T].role === 'keyed')
    .sort();
}
