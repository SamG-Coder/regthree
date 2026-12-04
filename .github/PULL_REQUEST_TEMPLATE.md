## What this changes

<!-- One feature or fix. What does the new syntax mean, or what was broken? -->

## Example

```text
/your program here/iy
```

<!-- Paste `node bin/r3.mjs explain` output and/or a screenshot for anything visual. -->

## Checklist

- [ ] It still looks like regex (reuses real regex/PCRE syntax)
- [ ] `npm test` passes
- [ ] New tokens have parser tables, tests (including an error case) and a SPEC section
- [ ] New examples added and `npm run examples` run
- [ ] Checked in the playground with no console or shader errors
- [ ] No new per-instance work in the render loop; draws still merge by (geometry, material, motions)
