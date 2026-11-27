#!/usr/bin/env bash
# MariaDB/MySQL محلیِ توسعه (فقط آزمایشی؛ ADR-015). داده در .data/<flavor>.
# استفاده: DB_FLAVOR=mariadb|mysql bash scripts/dev-db.sh start|stop|status|reset
#   mariadb: سرور سیستم (mariadbd) روی پورت 33061 · mysql: MySQL 8 از MYSQL8_BASE (پیش‌فرض /opt/mysql8/root/usr) روی 33062
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FLAVOR="${DB_FLAVOR:-mariadb}"
DATA="$ROOT/.data/$FLAVOR"
SOCK="$ROOT/.data/$FLAVOR.sock"
LOG="$ROOT/.data/$FLAVOR.log"
DBNAME="${DB_NAME:-homee_dev}"
case "$FLAVOR" in
  mariadb) PORT="${DB_PORT:-33061}"; SERVER="$(command -v mariadbd)"; CLIENT="$(command -v mariadb)"
           INSTALL=("$(command -v mariadb-install-db)" "--datadir=$DATA" "--auth-root-authentication-method=normal" "--skip-test-db") ; BASEARGS=() ;;
  mysql)   PORT="${DB_PORT:-33062}"; B="${MYSQL8_BASE:-/opt/mysql8/root/usr}"; SERVER="$B/sbin/mysqld"; CLIENT="$B/bin/mysql"
           BASEARGS=("--no-defaults" "--secure-file-priv=NULL" "--basedir=$B" "--lc-messages-dir=$B/share/mysql")
           INSTALL=("$SERVER" "--no-defaults" "--secure-file-priv=NULL" "--initialize-insecure" "--datadir=$DATA" "${BASEARGS[@]}") ;;
  *) echo "DB_FLAVOR باید mariadb یا mysql باشد"; exit 2 ;;
esac
AS=""; if [ "$(id -u)" = "0" ]; then AS="mysql"; fi
as() { if [ -n "$AS" ]; then su "$AS" -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
q() { "$CLIENT" -h 127.0.0.1 -P "$PORT" -u root --protocol=tcp "$@"; }
alive() { q -e "SELECT 1" >/dev/null 2>&1; }
case "${1:-}" in
  start)
    mkdir -p "$ROOT/.data"
    if [ -n "$AS" ]; then chown -R "$AS" "$ROOT/.data"; chmod 755 "$ROOT" "$ROOT/.." 2>/dev/null || true; fi
    if [ ! -f "$DATA/ibdata1" ]; then as "${INSTALL[*]}" >/dev/null 2>&1 || { echo "مقداردهی اولیهٔ $FLAVOR ناموفق"; exit 1; }; fi
    if ! alive; then
      as "nohup '$SERVER' ${BASEARGS[*]:-} --datadir='$DATA' --port=$PORT --bind-address=127.0.0.1 --socket='$SOCK' --pid-file='$DATA/server.pid' \
        --max-connections=200 --innodb-flush-log-at-trx-commit=2 --skip-log-bin --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci \
        >'$LOG' 2>&1 &"
      for i in $(seq 1 60); do alive && break; sleep 0.5; done
    fi
    alive || { echo "سرور بالا نیامد؛ $LOG را ببینید"; tail -5 "$LOG"; exit 1; }
    q -e "CREATE DATABASE IF NOT EXISTS \`$DBNAME\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
    echo "$FLAVOR آماده است: mysql://root@127.0.0.1:$PORT/$DBNAME  ($(q -N -e 'SELECT VERSION()'))"
    ;;
  stop)   q -e "SHUTDOWN" 2>/dev/null || true ;;
  status) alive && echo "$FLAVOR روی پورت $PORT فعال است" || { echo "$FLAVOR فعال نیست"; exit 1; } ;;
  reset)  bash "$0" stop; sleep 1; rm -rf "$DATA"; bash "$0" start ;;
  *) echo "usage: DB_FLAVOR=mariadb|mysql $0 start|stop|status|reset"; exit 2 ;;
esac
