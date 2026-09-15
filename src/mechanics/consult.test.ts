import {consultedBy, consultedIn} from './consult';
import type {Engagement, Scope} from './scope';

describe('a hook can only be asked in the shape it is declared for', () => {
  it('refuses a two-sided hook from one side', () => {
    expect(() => consultedBy({} as Scope, 'damage')).toThrow(/across an engagement/);
    expect(() => consultedBy({} as Scope, 'accuracy')).toThrow(/across an engagement/);
  });

  it('refuses a one-sided hook from an engagement', () => {
    expect(() => consultedIn({} as Engagement, 'residual')).toThrow(/from one side/);
    expect(() => consultedIn({} as Engagement, 'speed')).toThrow(/from one side/);
  });
});
