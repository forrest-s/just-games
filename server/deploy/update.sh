#!/bin/bash
# Gets the latest code and restarts the API. Also does the first install.
# Run on the server: sudo bash /opt/just-games/server/deploy/update.sh
set -euo pipefail

APP=/opt/just-games
SETTINGS=/etc/just-games/api.env

[[ $EUID -eq 0 ]] || { echo "run this with sudo"; exit 1; }

# in a function so bash has read all of it before git changes this file
main() {
    cd "$APP"
    git pull --ff-only
    cd server

    if [[ "$(node --version 2>/dev/null)" != v24.* ]]; then
        echo "Install Node 24 first, then run this again."
        exit 1
    fi

    # an account that can't log in
    id just-games &>/dev/null || useradd --system --user-group --no-create-home --shell /usr/sbin/nologin just-games

    # only root can read the settings. systemd passes them on to the API
    mkdir -p "$(dirname "$SETTINGS")"
    [[ -e "$SETTINGS" ]] || install -m 600 deploy/api.env "$SETTINGS"
    if grep -qE '^[A-Z_]+=\s*$' "$SETTINGS"; then
        echo "Fill in the empty settings, then run this again: sudo nano $SETTINGS"
        exit 1
    fi

    # packages don't get to run anything while being installed as root
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund

    cp deploy/just-games-api.service /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --quiet just-games-api
    systemctl restart just-games-api

    local port
    port=$(sed -n 's/^PORT=//p' "$SETTINGS")
    if curl -fs -o /dev/null --max-time 5 --retry 20 --retry-delay 1 --retry-connrefused "http://127.0.0.1:$port/health"; then
        echo "The API is running"
    else
        echo "The API is NOT running, see: journalctl -u just-games-api -n 30"
        exit 1
    fi

    # last, so that a problem here can't get in the way of an update
    bash deploy/backups.sh
}

main "$@"
