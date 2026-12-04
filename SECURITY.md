# Security Policy

## Supported versions

Only the latest release on the `main` branch receives fixes.

## What counts as a security issue

RegThree compiles untrusted text (programs from shared links, AI output) into WebGL scenes, so the interesting
classes of bug are:

- script or HTML injection through program text (for example via the playground's highlighter, error messages,
  emoji or `\Q…\E` text)
- a program that bypasses the instance budget or recursion limits and hangs or crashes the tab
- the local dev server (`tools/serve.mjs`) serving files outside the repository

A program that is merely slow within the documented budgets is a performance bug, not a security issue.

## Reporting

Please **do not** open a public issue. Use GitHub's private vulnerability reporting:
**Security → Report a vulnerability** on the repository page.

Include the RegThree program or steps that reproduce the problem, the browser and OS, and the impact you observed.
You can expect an acknowledgement within a few days. Once a fix is released, we are happy to credit you in the
changelog unless you would rather stay anonymous.
