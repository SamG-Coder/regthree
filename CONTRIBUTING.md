# Contributing to RegThree

Thanks for wanting to make regex render things. RegThree is a joke, but it is a well-tested joke, and contributions
are held to the same standard as any serious project.

## Ground rules

1. **It must look like regex.** New syntax must reuse real regex or PCRE syntax: escapes, groups, `(?…)`
   constructs, quantifiers, character classes, POSIX classes, Unicode properties, verbs, flags. Proposals that
   invent non-regex syntax will be politely declined. Proposals that find a new, silly meaning for an existing
   regex feature will be enthusiastically reviewed.
2. **It must stay fast.** One draw call per (geometry, material, motion) key. Motions run on the GPU. No per-instance
   work in the render loop. See [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
3. **The compiler stays three-free.** `src/parse.js`, `src/compile.js` and friends must run in Node without
   three.js. The plan is plain data.
4. **Errors are features.** Every new failure mode needs a caret-pointed `RegThreeError`, with a "Did you mean…?"
   suggestion where possible.
5. **Deterministic.** All randomness in the compiler goes through the seeded `rng`.

[AGENTS.md](AGENTS.md) has the architecture and the full list of invariants. It is written for AI agents and
applies equally to humans.

## Development

No dependencies, no build step. You need Node 18 or newer.

```text
git clone https://github.com/SamG-Coder/regthree.git
cd regthree
npm test                 # parser, compiler, every example, every code block in the docs
npm run serve            # playground at http://localhost:5173
node bin/r3.mjs help     # CLI
```

## Adding a feature

Every new token needs all of the following, in the same pull request:

- [ ] a table entry in the parser (`src/parse.js` or the area's module)
- [ ] compiler support that merges into existing draws
- [ ] runtime support, if it renders (`src/runtime/…`)
- [ ] tests, including at least one error case
- [ ] at least one example in the area's `src/examples-*.js`, then `npm run examples` to refresh `examples/*.r3`
- [ ] a section in [docs/SPEC.md](docs/SPEC.md), and a line in the §0 system prompt of
      [docs/LLM_TRAINING_MANUAL.md](docs/LLM_TRAINING_MANUAL.md) if it is common
- [ ] a manual check in the playground with no console or shader errors

Code blocks in the docs are tests: any untagged fenced block whose content starts with `/` is compiled by
`npm test`. Tag deliberately broken examples as ```` ```text ````.

## Pull requests

- Keep each pull request to one feature or fix.
- Describe what the new syntax means, why that regex feature was the right one to reuse, and what it costs
  (draw calls, triangles, passes). `node bin/r3.mjs explain` output is welcome.
- Include a screenshot or a playground link for anything visual.
- CI must pass.

## Reporting bugs

Open an issue with the smallest RegThree program that shows the problem, what you expected, what happened, and
your browser and GPU. The playground's **Copy link** button produces a URL that contains the program.

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). Be kind; the teapot is watching.
