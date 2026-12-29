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

## Adding a game template

A template lets anyone create a server of your game from **Add server**, without knowing its settings. It is one folder in
`templates/`, named after the game (lowercase letters, digits and dashes):

- `template.json`: the fields below. Copy [Sandbox's](templates/sandbox/template.json) for a game without a key, or
  [Emrald's](templates/emrald/template.json) for one with a key and addons.
- `cover.png` (optional): 910x512, 300 KB at most, an image you have the right to share.

| Field | What it holds |
|---|---|
| `name` | The game's name |
| `description` | One sentence, 120 characters at most |
| `game` | The game's package, `org.game` |
| `map` | The map's package, or `""` when the game chooses it |
| `note` | A line shown under the form, or `""` |
| `args` | The launch arguments to ask for, or `[]` |
| `workshop` | The Workshop addons to offer, or `[]` |

An argument has a `name` (`+authorize`), a `label` and a `help` text that says where to find its value. Add
`"required": true` when the server cannot start without it, and a `link` (`label` and https `url`) to the page that
gives it. Never put a key in a template.

An addon is `{ "id": "3848825053" }`: its title and picture come from Steam. Add `"default": true` to tick it from the
start. A server only loads the addons ticked, not those they require, so list these too.

Check it, then look at it in dev mode under **Add server**:

```bash
npm run check:templates
```

In the pull request, say how you are linked to the game and whether you started a real server with these settings.

## Conventions

- Commits follow [Conventional Commits](https://www.conventionalcommits.org): `feat(web): add the players page`,
  `fix(panel): keep the console after a restart`. Lowercase, imperative, no final period.
- The panel (`src/`) is plain Node.js with no runtime dependency: keep it that way.
- Code, comments and interface text are in English.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
