# sboxAdmin

A web panel to install and run [s&box](https://sbox.game) dedicated servers on your own Linux or Windows machine.
Set it up in a minute; everything else happens in the browser.

![The dashboard: every server of the machine, with live CPU and memory](docs/screenshots/dashboard.png)

## Features

- **Servers**: any number per machine, each with its own install folder, ports and an ordered list of launch
  arguments whose values stay hidden until you ask to see one. They start with the panel, restart after a crash (paused
  after 5 crashes in 10 minutes) and update with steamcmd before each start. The Steam client libraries the server
  needs but does not ship are linked for it.
- **Updates**: a server says when Steam has a newer s&box server build than the one it runs, and that it needs a
  restart. The panel says when a newer sboxAdmin is out and installs it from a button. A server can be reinstalled from
  scratch, keeping its settings, admins, addons and game data.
- **Live console**: the server's output as it comes, commands sent to its console, command history, a filter, and
  daily log files kept 14 days.
- **Templates**: a new server starts blank or from a game's template, which fills in its package, launch arguments and
  Workshop addons, and says where to get the key it needs. Sandbox, Emrald and DXRP are included, and
  [any game can be added](CONTRIBUTING.md#adding-a-game-template).
- **Workshop**: `config/workshop.json` as a list with item titles, saved on several servers at once, or a Workshop
  collection (`+host_workshop_collection`).
- **Admins**: the server's `config/users.json` (SteamID64 and claims) as a form.
- **Restarts**: daily restart times per server, with chat warnings before (`say`) and a way to skip the next one.
  On Linux, a weekly reboot of the whole machine.
- **Monitoring**: CPU, memory and disk of the machine, CPU and memory of each server, from the last 5 minutes to
  the last 30 days, with starts, restarts and crashes marked on the charts. The history is kept on disk, so it
  survives a restart of the panel or of the machine.
- **Players**: who is online, players over time, peak, different players and average session, how sessions ended
  (left, or the server stopped, restarted or crashed) and who the server refused at connection, with its reason.
  Read from the server's own output and kept 30 days.
- **Panel users**: a master account, plus users with permissions (view the console, send commands, control servers,
  edit settings, edit files, manage servers, panel settings, manage users), and an activity log of every action.

| | |
|---|---|
| ![A server's overview: status, uptime, CPU and memory over 24 hours](docs/screenshots/server.png) | ![A server's players: who is online, players over time, how sessions ended](docs/screenshots/players.png) |
| ![The live console](docs/screenshots/console.png) | ![Workshop items of a server](docs/screenshots/workshop.png) |
| ![Scheduled restarts](docs/screenshots/restarts.png) | ![The activity log of the panel](docs/screenshots/activity.png) |

Stopping a server sends `quit` to its console, then SIGTERM after 30 s, then SIGKILL. The game server token is never
sent back to the browser once saved. The values of launch arguments, which may be keys, are hidden in the panel, the
console and the logs; only users who may edit a server's settings can read one.

## Install

Every [release](https://github.com/lucasdesca/sbox-admin/releases/latest) ships an installer for Linux and a zip for
Windows, both for x86_64. macOS will follow once s&box ships a macOS server.

### Linux

Debian 12/13 or Ubuntu 22.04/24.04, as root:

```bash
curl -fsSL https://github.com/lucasdesca/sbox-admin/releases/latest/download/install.sh | sudo bash
```

It installs the system packages, a `sbox` user, a private Node.js, Valve's steamcmd, the panel and the `sbox-admin`
systemd service. To read the installer before running it, download `install.sh` from the release page, then
`sudo bash install.sh`.

It ends with the panel's address and a setup code:

```
   s&  boxAdmin 0.2.1
  Installed and running.

  Panel        http://203.0.113.10:37015
  Setup code   K7QP-3MZD

  1. Open the panel in your browser.
  2. Enter the setup code and create your master account.
```

Running the installer again (same command) updates the panel and keeps servers, users and settings. So does the
**Update now** button the panel shows when a newer version is out, and `sudo sbox-admin update`.

Options, as environment variables: `SBOXADMIN_PORT` (panel port, default 37015), `SBOXADMIN_GAME_PORTS` (UDP range
opened when ufw is active, default `27015:27100`), `SBOXADMIN_USER` (default `sbox`).

### Windows

Windows 10/11 or Windows Server 2019 and later. No administrator rights are needed.

1. Download
   [`sbox-admin-windows.zip`](https://github.com/lucasdesca/sbox-admin/releases/latest/download/sbox-admin-windows.zip)
   and unpack it where the servers will live, in a short path such as `C:\sboxAdmin`.
2. Double-click `sboxAdmin.cmd`. A window opens and the panel shows in your browser.
3. Enter the setup code written in that window and create your master account.

Everything stays in that folder: the panel (`app`), its Node.js (`node`), then `data`, `servers` and `steamcmd` as
they are created. The panel and its servers run with your Windows account, as long as the sboxAdmin window is open.
To start it when you log in, turn on **Start with Windows** in the panel's settings.

When a newer version is out, the panel shows an **Update now** button: it downloads the release, replaces `app`
and `node`, and starts again in a new window. By hand: stop sboxAdmin, delete the `app` and `node` folders, then
unpack the new release in the same place.

### First server

In the panel, **Add server**: the first start downloads the s&box server (about 10 GB).

## Joining a server

s&box servers are reached through Steam's relay, so players do not need the machine's address. Type `status` in the
server's console (the **Live console** page) to get its lobby id; players join from the game's console with
`connect <lobbyId>`. A game server token (in the server's **Settings**) keeps the same Steam ID at every start.

## Command line

Linux, with `sudo`:

```
sbox-admin new-code   # one-time code to set the master account again (lost password)
sbox-admin update     # install the latest release
sbox-admin logs       # panel logs
sbox-admin restart    # restart the panel; servers are stopped cleanly and start again
sbox-admin stop       # stop the panel and its servers
```

Windows, in a terminal opened in the sboxAdmin folder:

```
sboxAdmin.cmd new-code     # one-time code to set the master account again (lost password)
sboxAdmin.cmd stop-panel   # stop the panel and its servers cleanly
```

Pressing Ctrl+C in the sboxAdmin window stops it cleanly too. The panel's log is `data\panel.log`.

## Taking over existing servers

Servers already installed on a Linux machine (for example by a guide using systemd and screen) can be moved into the
panel:

1. Stop and disable the old service, e.g. `sudo systemctl disable --now sbox@s1`.
2. Make sure the install folder belongs to the panel user: `sudo chown -R sbox:sbox /home/sbox/s1`.
3. In the panel, **Add server**, and put the folder (`/home/sbox/s1`) in "Existing install folder".
4. In **Settings**, copy the old launch arguments: hostname, ports, token, and the others in "Launch arguments".

## Security

- The panel answers in plain HTTP on its port. Reached over the internet, what you type (your password included)
  is not encrypted: keep the port closed to the world when you can (firewall rule for your own IP, VPN or SSH
  tunnel), or turn on HTTPS.
- HTTPS: put your certificate in the panel's data folder as `tls/cert.pem` and `tls/key.pem`
  (`/var/lib/sbox-admin/tls/` on Linux, `data\tls\` on Windows), then restart the panel.
- Passwords hashed with scrypt; sessions in HttpOnly, SameSite=Strict cookies; every write needs a custom header (no
  cross-site requests); logins locked after 5 failures per IP, the lock doubling up to one hour.
- Linux: the panel and the servers run as the `sbox` user, not root. Two root actions are allowed to it (sudoers
  rules): `/usr/sbin/reboot`, for machine reboots, and starting `sbox-admin-update.service`, which installs the
  latest release.
- Updates: the panel asks GitHub for the latest release every 5 minutes. An update is downloaded from that release
  and checked against its `SHA256SUMS` before anything is replaced. While it installs, the panel restarts: servers
  are stopped cleanly and those set to start with the machine come back.
- Windows: the panel and the servers run with the account that started them, without administrator rights.
- Whoever logs in to the panel can do anything that account can do on the machine: choose strong passwords and give
  each panel user only the permissions they need.

## Files

On Windows everything is in the folder the zip was unpacked in. On Linux:

| Path | What |
|---|---|
| `/opt/sbox-admin/app`, `/opt/sbox-admin/node` | The panel and its Node.js |
| `/opt/sbox-admin/update.sh` | Installs the latest release (the panel's update button, `sbox-admin update`) |
| `/var/lib/sbox-admin` | Settings, panel users, servers, logs, activity, performance and player history |
| `/home/sbox/servers/<id>` | Server installs created by the panel |
| `/home/sbox/steamcmd` | steamcmd |

## Uninstall

Linux:

```bash
sudo systemctl disable --now sbox-admin
sudo rm -rf /opt/sbox-admin /etc/systemd/system/sbox-admin.service /etc/systemd/system/sbox-admin-update.service
sudo rm -rf /etc/sudoers.d/sbox-admin /usr/local/bin/sbox-admin
sudo rm -rf /var/lib/sbox-admin   # panel data
sudo rm -rf /home/sbox/servers    # server installs
```

Windows: turn off **Start with Windows** in the panel's settings, stop sboxAdmin, then delete its folder.

## Development

Node.js 22 or newer, on Linux or Windows.

- `src/`: the panel, plain Node.js with no dependency.
- `templates/`: the game templates, one folder each with a `template.json` and an optional `cover.png` (16:9).
- `web/`: its interface, React and TypeScript with Tailwind CSS and shadcn/ui, built by Vite into `web/dist`. A
  release packs the built files, so an installed panel needs nothing but Node.js.

```bash
npm ci --prefix web   # once: the web UI's dependencies
npm run build         # the web UI, then dist/install.sh, dist/sbox-admin-windows.zip and dist/SHA256SUMS
npm run dev           # the panel on http://localhost:37015, with a fake s&box server and data in .dev-data/
npm run dev:web       # the web UI with hot reload (it talks to the panel started by npm run dev)
npm run lint
```

Dev mode touches nothing real: steamcmd, the s&box server and the panel's own update are acted out.
`SBOXADMIN_RELEASES` points the update check at another release list (GitHub's API format), for a fork.

Releases: push a tag `vX.Y.Z` (matching `version` in `package.json`); the GitHub workflow builds the Linux installer,
the Windows zip and their checksums and attaches them to the release, where the install steps above and the panel's
update get them.

## Credits

Built with [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com)
on [Base UI](https://base-ui.com) and [Recharts](https://recharts.org). Icons from [Lucide](https://lucide.dev) (ISC
license). Fonts: [Poppins](https://fonts.google.com/specimen/Poppins) and
[JetBrains Mono](https://www.jetbrains.com/lp/mono/) (SIL Open Font License). The Windows release includes
[Node.js](https://nodejs.org) (its license is in the `node` folder).

s&box is made by Facepunch Studios; this project is not affiliated with Facepunch or Valve.

## License

[MIT](LICENSE)
