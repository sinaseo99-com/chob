#!/usr/bin/env bash
# PostgreSQL محلیِ توسعه (فقط آزمایشی). داده در .data/pg نگهداری می‌شود.
# استفاده: bash scripts/dev-db.sh start|stop|status|reset
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$ROOT/.data/pg"
PORT="${DB_PORT:-54329}"
SOCK="$ROOT/.data/sock"
DBNAME="${DB_NAME:-homee_dev}"

# PostgreSQL با کاربر root اجرا نمی‌شود؛ در آن حالت با کاربر postgres اجرا می‌کنیم.
run() { if [ "$(id -u)" = "0" ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }

case "${1:-}" in
  start)
    mkdir -p "$ROOT/.data" "$SOCK"
    if [ "$(id -u)" = "0" ]; then chown -R postgres "$ROOT/.data"; chmod 755 "$ROOT" "$ROOT/.." 2>/dev/null || true; fi
    if [ ! -f "$DATA/PG_VERSION" ]; then
      run "'$PGBIN/initdb' -D '$DATA' -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null"
    fi
    if ! run "'$PGBIN/pg_isready' -h 127.0.0.1 -p $PORT -q"; then
      run "'$PGBIN/pg_ctl' -D '$DATA' -o \"-p $PORT -k $SOCK -c listen_addresses=127.0.0.1 -c max_connections=100 -c fsync=off\" -l '$ROOT/.data/pg.log' -w start >/dev/null"
    fi
    run "'$PGBIN/psql' -h 127.0.0.1 -p $PORT -U postgres -tAc \"SELECT 1 FROM pg_database WHERE datname='$DBNAME'\"" | grep -q 1 \
      || run "'$PGBIN/createdb' -h 127.0.0.1 -p $PORT -U postgres '$DBNAME'"
    echo "PostgreSQL آماده است: postgres://postgres@127.0.0.1:$PORT/$DBNAME"
    ;;
  stop)   run "'$PGBIN/pg_ctl' -D '$DATA' -m fast stop" || true ;;
  status) run "'$PGBIN/pg_isready' -h 127.0.0.1 -p $PORT" ;;
  reset)  bash "$0" stop; rm -rf "$ROOT/.data"; bash "$0" start ;;
  *) echo "usage: $0 start|stop|status|reset"; exit 2 ;;
esac
