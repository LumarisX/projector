# Battle Projector

Given a battle state and what each side does, it computes **every state that can result and how
likely each is** — exactly, by enumerating branches rather than sampling them.

That sentence is the product. Everything else is in service of it.

## What this is not

- **Not a damage calculator.** `@smogon/calc` answers "how much damage" with a min-max range and an
  approximated KO chance. Damage is one tier inside this, and "what is the KO chance" is a *query
  against the output*, not the output.
- **Not a battle simulator.** A simulator plays out **one** path with an RNG. This enumerates **all**
  paths with weights. `pdz-sim` is the *oracle* — the reference this is tested against — and calling
  this a simulator would make the correctness story unexplainable.
- **Not a solver or a search.** There is no objective, no game tree, and it never chooses anything.
  What each side does is an input. It pushes a probability distribution forward N steps, which is a
  Markov chain evolution.

## The shape

```
Battle + Instruction ──advance──▶ Distribution<Battle>
                                        │
                                        ├── pick one ──▶ Battle ──advance──▶ …
                                        └── analyse ──▶ KO probability, damage range,
                                                        survival curve, charts, text
```

One type in and out. Instructions are separate from state. Analysis is a layer of functions over the
result, never baked into it.

## Why exactness is the whole point

Branches that reach the same state **merge**, and their probabilities add. If a move always kills and
a crit also always kills, both collapse to one outcome at probability 1.0 and the crit is *provably*
irrelevant — nobody writes a rule saying so, it falls out of keying outcomes by resulting state
rather than by path.

Merging is simultaneously the correctness mechanism and the thing that keeps the state space
tractable. Sampling would destroy both.

## Where this came from

This project supersedes `../dmg`, a fork of `@pkmn/dmg`. That work established the probability model,
proved the approach, and produced a large body of findings — but it inherited a data model built for
a one-sided damage calculator, and the architecture needed for a two-sided battle projector is
different enough to be worth starting clean.

Read the docs in this order:

| | |
| --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | the design to build, and why each piece is shaped that way |
| [`docs/INHERITANCE.md`](docs/INHERITANCE.md) | what to carry over from `dmg`, what to leave, and why |
| [`docs/FINDINGS.md`](docs/FINDINGS.md) | bugs, traps, measurements and rejected designs — the expensive knowledge |
| [`docs/RULES.md`](docs/RULES.md) | the disciplines that made the difference |
