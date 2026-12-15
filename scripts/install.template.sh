#!/usr/bin/env bash
# sbox-admin installer: s&box dedicated servers managed from a web panel.
# Debian 12/13 or Ubuntu 22.04/24.04, x86_64. Run as root:  sudo bash install.sh
# Safe to run again: it updates the panel and keeps your servers, users and settings.
#
# Options (environment variables):
#   SBOXADMIN_PORT=37015      panel port (first install only; later: Settings file)
#   SBOXADMIN_USER=sbox       system user that runs the panel and the servers
#   SBOXADMIN_GAME_PORTS=27015:27100   UDP range opened in ufw when ufw is active
set -euo pipefail

SBOXADMIN_VERSION="__VERSION__"
PANEL_PORT="${SBOXADMIN_PORT:-37015}"
RUN_USER="${SBOXADMIN_USER:-sbox}"
GAME_PORTS="${SBOXADMIN_GAME_PORTS:-27015:27100}"
APP_ROOT=/opt/sbox-admin
DATA_DIR=/var/lib/sbox-admin
NODE_MAJOR=__NODE_MAJOR__

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mWarning:\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }
as_user() { runuser -u "$RUN_USER" -- "$@"; }

payload() {
cat <<'__SBOXADMIN_PAYLOAD__'
__PAYLOAD__
__SBOXADMIN_PAYLOAD__
}

check_system() {
  [ "$(id -u)" -eq 0 ] || die "run it as root: sudo bash install.sh"
  [ "$(uname -m)" = "x86_64" ] || die "only x86_64 is supported (the s&box server is x86_64)"
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    debian | ubuntu) ;;
    *) die "Debian or Ubuntu only (this is ${PRETTY_NAME:-unknown})" ;;
  esac
  say "sboxAdmin $SBOXADMIN_VERSION on $PRETTY_NAME"
}

install_packages() {
  say "Installing system packages"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  # lib32gcc-s1 / lib32stdc++6: steamcmd is a 32-bit program. libfontconfig1: needed by the s&box server.
  apt-get install -y -qq curl ca-certificates tar xz-utils locales sudo lib32gcc-s1 lib32stdc++6 libfontconfig1 >/dev/null
  if [ -f /etc/locale.gen ] && ! locale -a 2>/dev/null | grep -qi '^en_US.utf8$'; then
    sed -i 's/^# *en_US.UTF-8 UTF-8/en_US.UTF-8 UTF-8/' /etc/locale.gen
    locale-gen >/dev/null 2>&1 || locale-gen en_US.UTF-8 >/dev/null 2>&1 || true
  fi
}

create_user() {
  if ! id "$RUN_USER" >/dev/null 2>&1; then
    say "Creating the system user '$RUN_USER'"
    useradd -m -s /bin/bash "$RUN_USER"
  fi
  USER_HOME="$(getent passwd "$RUN_USER" | cut -d: -f6)"
  install -d -o "$RUN_USER" -g "$RUN_USER" "$USER_HOME/servers"
}

install_node() {
  local want file sum
  say "Getting Node.js $NODE_MAJOR (private copy in $APP_ROOT/node)"
  local base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  local sums
  sums="$(curl -fsSL "$base/SHASUMS256.txt")" || die "cannot reach nodejs.org"
  file="$(printf '%s\n' "$sums" | awk '/linux-x64\.tar\.xz$/ {print $2; exit}')"
  sum="$(printf '%s\n' "$sums" | awk '/linux-x64\.tar\.xz$/ {print $1; exit}')"
  [ -n "$file" ] || die "no Node.js build found"
  want="${file#node-}"; want="${want%-linux-x64.tar.xz}"
  if [ -x "$APP_ROOT/node/bin/node" ] && [ "$("$APP_ROOT/node/bin/node" --version)" = "$want" ]; then
    return
  fi
  local tmp; tmp="$(mktemp -d)"
  curl -fsSL "$base/$file" -o "$tmp/$file"
  echo "$sum  $tmp/$file" | sha256sum -c --quiet - || die "Node.js download is corrupted"
  rm -rf "$APP_ROOT/node.new"
  mkdir -p "$APP_ROOT/node.new"
  tar -xJf "$tmp/$file" -C "$APP_ROOT/node.new" --strip-components=1 --no-same-owner
  rm -rf "$APP_ROOT/node" "$tmp"
  mv "$APP_ROOT/node.new" "$APP_ROOT/node"
}

install_app() {
  say "Installing the panel in $APP_ROOT/app"
  rm -rf "$APP_ROOT/app.new"
  mkdir -p "$APP_ROOT/app.new"
  payload | base64 -d | tar -xz -C "$APP_ROOT/app.new" --no-same-owner
  rm -rf "$APP_ROOT/app"
  mv "$APP_ROOT/app.new" "$APP_ROOT/app"
  chmod -R go-w "$APP_ROOT"
}

install_steamcmd() {
  local dir="$USER_HOME/steamcmd"
  if [ ! -x "$dir/steamcmd.sh" ]; then
    say "Getting steamcmd (Valve)"
    as_user mkdir -p "$dir"
    curl -fsSL https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz | as_user tar -xz -C "$dir"
  fi
  say "Updating steamcmd (first run can take a minute)"
  local i
  for i in 1 2 3; do
    if (cd "$dir" && as_user ./steamcmd.sh +quit >/dev/null 2>&1); then break; fi
    [ "$i" = 3 ] && warn "steamcmd did not finish its self-update; the panel will retry when installing a server"
  done
  # The s&box server loads Steamworks from ~/.steam/sdk64/steamclient.so, which it does not ship.
  if [ -f "$dir/linux64/steamclient.so" ]; then
    as_user mkdir -p "$USER_HOME/.steam/sdk64"
    as_user ln -sf "$dir/linux64/steamclient.so" "$USER_HOME/.steam/sdk64/steamclient.so"
  fi
}

prepare_data() {
  install -d -m 700 -o "$RUN_USER" -g "$RUN_USER" "$DATA_DIR"
  if [ ! -f "$DATA_DIR/settings.json" ]; then
    printf '{\n  "port": %s\n}\n' "$PANEL_PORT" | as_user tee "$DATA_DIR/settings.json" >/dev/null
    chmod 600 "$DATA_DIR/settings.json"
  fi
  PANEL_PORT="$(grep -o '"port": *[0-9]*' "$DATA_DIR/settings.json" | grep -o '[0-9]*$' || echo "$PANEL_PORT")"

  PUBLIC_IP="$(curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
  [ -n "$PUBLIC_IP" ] || PUBLIC_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
}

install_service() {
  say "Installing the service"
  # As root, the panel may do two things and nothing else: reboot the machine, and start the update service below.
  {
    printf '%s ALL=(root) NOPASSWD: /usr/sbin/reboot\n' "$RUN_USER"
    printf '%s ALL=(root) NOPASSWD: /usr/bin/systemctl start sbox-admin-update.service\n' "$RUN_USER"
  } >/etc/sudoers.d/sbox-admin
  chmod 440 /etc/sudoers.d/sbox-admin
  visudo -cf /etc/sudoers.d/sbox-admin >/dev/null || { rm -f /etc/sudoers.d/sbox-admin; warn "sudoers rules refused: machine reboots and updates from the panel will not work"; }

  # Written aside then moved in place: an update runs this very file while the installer replaces it.
  cat >"$APP_ROOT/update.sh.new" <<EOF
#!/bin/sh
# Installs the latest sbox-admin release: downloads its installer, checks it against the release's checksums, runs it.
# Run by "sudo sbox-admin update" and by the panel's Update button (sbox-admin-update.service).
set -eu
RELEASE=https://github.com/lucasdesca/sbox-admin/releases/latest/download

main() {
  tmp="\$(mktemp -d)"
  trap 'rm -rf "\$tmp"' EXIT
  curl -fsSL "\$RELEASE/install.sh" -o "\$tmp/install.sh"
  curl -fsSL "\$RELEASE/SHA256SUMS" -o "\$tmp/SHA256SUMS"
  (cd "\$tmp" && grep ' install.sh\$' SHA256SUMS | sha256sum -c --quiet -)
  SBOXADMIN_USER=$RUN_USER SBOXADMIN_GAME_PORTS=$GAME_PORTS bash "\$tmp/install.sh"
}

main
EOF
  chmod 755 "$APP_ROOT/update.sh.new"
  mv -f "$APP_ROOT/update.sh.new" "$APP_ROOT/update.sh"

  cat >/usr/local/bin/sbox-admin <<EOF
#!/bin/sh
# sbox-admin command line. new-code: a one-time code to set the master account again.
case "\${1:-}" in
  logs) exec journalctl -u sbox-admin -f ;;
  status | restart | stop | start) exec systemctl "\$1" sbox-admin ;;
  update) exec $APP_ROOT/update.sh ;;
  *)
    if [ "\$(id -u)" -eq 0 ]; then
      exec runuser -u $RUN_USER -- env SBOXADMIN_DATA=$DATA_DIR $APP_ROOT/node/bin/node $APP_ROOT/app/src/main.js "\$@"
    fi
    exec env SBOXADMIN_DATA=$DATA_DIR $APP_ROOT/node/bin/node $APP_ROOT/app/src/main.js "\$@"
    ;;
esac
EOF
  chmod 755 /usr/local/bin/sbox-admin

  if [ ! -d /run/systemd/system ]; then
    warn "systemd is not running here: start the panel yourself with: runuser -u $RUN_USER -- env SBOXADMIN_DATA=$DATA_DIR SBOXADMIN_SERVERS_ROOT=$USER_HOME/servers SBOXADMIN_STEAMCMD=$USER_HOME/steamcmd $APP_ROOT/node/bin/node $APP_ROOT/app/src/main.js serve"
    NO_SYSTEMD=1
    return
  fi

  cat >/etc/systemd/system/sbox-admin.service <<EOF
[Unit]
Description=sbox-admin (s&box servers and web panel)
After=network-online.target
Wants=network-online.target

[Service]
User=$RUN_USER
WorkingDirectory=$USER_HOME
Environment=SBOXADMIN_DATA=$DATA_DIR
Environment=SBOXADMIN_SERVERS_ROOT=$USER_HOME/servers
Environment=SBOXADMIN_STEAMCMD=$USER_HOME/steamcmd
Environment=LANG=en_US.UTF-8
ExecStart=$APP_ROOT/node/bin/node $APP_ROOT/app/src/main.js serve
Restart=always
RestartSec=3
# SIGTERM to the panel only: it stops each server cleanly ("quit") before exiting.
KillMode=mixed
TimeoutStopSec=120
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
  cat >/etc/systemd/system/sbox-admin-update.service <<EOF
[Unit]
Description=sbox-admin update (installs the latest release)
After=network-online.target

[Service]
Type=oneshot
ExecStart=$APP_ROOT/update.sh
EOF
  systemctl daemon-reload
  systemctl enable sbox-admin >/dev/null 2>&1
  systemctl restart sbox-admin
}

open_firewall() {
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
    say "ufw is active: opening $PANEL_PORT/tcp (panel) and $GAME_PORTS/udp (game servers)"
    ufw allow "$PANEL_PORT/tcp" >/dev/null
    ufw allow "$GAME_PORTS/udp" >/dev/null
  fi
}

warn_old_setup() {
  if systemctl list-units --all --plain --no-legend 'sbox@*' 2>/dev/null | grep -q .; then
    warn "servers started by other services (sbox@...) were found. They keep running; to manage them in the panel, see the README section \"Taking over existing servers\"."
  fi
}

finish() {
  # HTTPS only when the admin put a certificate in the data folder.
  local scheme=http
  [ -f "$DATA_DIR/tls/cert.pem" ] && [ -f "$DATA_DIR/tls/key.pem" ] && scheme=https
  local url="$scheme://${PUBLIC_IP:-<this machine>}:$PANEL_PORT"
  local code=""
  if [ -z "${NO_SYSTEMD:-}" ]; then
    local i
    for i in $(seq 1 30); do
      if [ -f "$DATA_DIR/setup-code.txt" ] || [ -f "$DATA_DIR/users.json" ]; then break; fi
      sleep 1
    done
    [ -f "$DATA_DIR/setup-code.txt" ] && code="$(cat "$DATA_DIR/setup-code.txt")"
  fi
  echo
  # The name as in the logo: "s&" in a white-on-blue block, then "boxAdmin".
  printf '  \033[1;97;44m s& \033[0m\033[1m boxAdmin\033[0m \033[2m%s\033[0m\n' "$SBOXADMIN_VERSION"
  if [ -z "${NO_SYSTEMD:-}" ]; then
    printf '  \033[1;32mInstalled and running.\033[0m\n\n'
  else
    printf '  \033[1;32mInstalled.\033[0m Start the panel with the command above.\n\n'
  fi
  printf '  Panel        \033[1;4;36m%s\033[0m\n' "$url"
  if [ -n "$code" ]; then
    printf '  Setup code   \033[1m%s\033[0m\n\n' "$code"
    echo "  1. Open the panel in your browser."
    echo "  2. Enter the setup code and create your master account."
  elif [ -f "$DATA_DIR/users.json" ]; then
    printf '\n  Already set up: log in with your account.\n'
    echo "  Lost it? Get a new setup code with: sudo sbox-admin new-code"
  else
    printf '\n  Get a setup code with: sudo sbox-admin new-code\n'
  fi
  printf '\n  \033[2mLogs: sbox-admin logs   Service: sbox-admin status | restart | stop   Update: sudo sbox-admin update\033[0m\n\n'
}

main() {
  check_system
  install_packages
  create_user
  install_node
  install_app
  install_steamcmd
  prepare_data
  install_service
  open_firewall
  warn_old_setup
  finish
}

main "$@"
