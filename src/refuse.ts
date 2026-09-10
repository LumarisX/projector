export class Refused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Refused';
  }
}

export function refuse(message: string): never {
  throw new Refused(message);
}

export function known<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) refuse(`this generation has no ${what}`);
  return value;
}
