# Contributing

Bug reports, ideas and pull requests are welcome.

## Reporting a bug

Open an issue with the **Bug report** form. The version (bottom of the panel's sidebar), the system and the panel's
log make most bugs quick to find: `sudo sbox-admin logs` on Linux, `data\panel.log` on Windows.

Security issues go through [the security policy](SECURITY.md), not an issue.

## Proposing a change

For anything larger than a small fix, open an issue first to agree on the idea: it saves rewriting a pull request.

1. Fork the repository and branch from `dev`. `main` holds the released code.
2. Set up and run the panel in dev mode, which touches nothing real (see
   [Development](README.md#development) in the README):

   ```bash
   npm ci --prefix web
   npm run dev       # the panel on http://localhost:37015 with a fake s&box server
   npm run dev:web   # the web UI with hot reload
   ```

3. Before opening the pull request, make sure these pass (the CI runs the same checks):

   ```bash
   npm run lint
   npm run build
   ```

4. Open the pull request against `dev`. Describe what changes and why; for an interface change, add a screenshot.

## Conventions

- Commits follow [Conventional Commits](https://www.conventionalcommits.org): `feat(web): add the players page`,
  `fix(panel): keep the console after a restart`. Lowercase, imperative, no final period.
- The panel (`src/`) is plain Node.js with no runtime dependency: keep it that way.
- Code, comments and interface text are in English.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
