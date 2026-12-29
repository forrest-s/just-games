#!/bin/bash
# Daily backups of the database, kept on this server for two weeks. Run with sudo bash:
#   backups.sh            sets them up and makes one now. update.sh does this too
#   backups.sh list       shows the backups
#   backups.sh check      proves the newest can be restored, using a temporary database
#   backups.sh restore    puts the newest into a new database, beside the live one. To pick an
#                         older one, add its full name from the list
set -euo pipefail

APP=/opt/just-games/server
SETTINGS=/etc/just-games/api.env
BACKUPS=/var/lib/just-games/backups

[[ $EUID -eq 0 ]] || { echo "run this with sudo"; exit 1; }

# Runs src/backup.ts as the API's own account. The settings are read by systemd, so they never
# appear in a command that other users could see.
run() {
    systemd-run --quiet --pipe --wait --collect --uid=just-games --working-directory="$APP" \
        --property=EnvironmentFile="$SETTINGS" --setenv=BACKUPS_DIR="$BACKUPS" \
        --property=NoNewPrivileges=yes --property=MemoryMax=200M \
        /usr/bin/node src/backup.ts "$@"
}

# pg_dump has to be at least as new as the database, so this comes from PostgreSQL's own
# packages. Only the tools are installed, not a database server.
install_tools() {
    local version
    version=$(run version)
    [[ "$version" =~ ^[0-9]+$ ]] || { echo "Couldn't read the database's version"; exit 1; }
    [[ -x "/usr/lib/postgresql/$version/bin/pg_dump" ]] && return
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -q
    apt-get install -yq postgresql-common ca-certificates
    /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
    apt-get install -yq --no-install-recommends "postgresql-client-$version"
}

setup() {
    install_tools
    cp "$APP"/deploy/just-games-backup.{service,timer} /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --quiet --now just-games-backup.timer
    if systemctl start just-games-backup.service; then
        echo "Backups are on. The newest:"
        ls -lh "$BACKUPS" | tail -1
    else
        echo "The backup did NOT work, see: journalctl -u just-games-backup -n 30"
        exit 1
    fi
}

case "${1:-setup}" in
    setup) setup ;;
    list) ls -lh "$BACKUPS" ;;
    check) run check ;;
    restore) run restore "${@:2}" ;;
    *) echo "Use list, check or restore, or nothing to set up"; exit 1 ;;
esac
