#!/bin/bash
# 双击启动 AI4S 看板：本机 Postgres、迁移、信源、预算确认，然后在后台跑网站、接口和采集。
# 只监听 127.0.0.1。模型调用在确认 llm 预算为每分钟 15、每小时和每天 750 之后才打开。
# 750 而不是 900：免费模型账号每天的次数有限，还要留给别的用途（2026-12-06 定）。
set -euo pipefail
cd "$(dirname "$0")"
# PATH（从访达、应用打开时没有终端的 PATH）、仓库级锁、认进程，和 stop.command 共用一份。
# shellcheck disable=SC1091
source scripts/local-control.sh
board_lock

if [[ ! -f .env ]]; then
  echo "缺少 .env" >&2
  exit 1
fi

brew services run postgresql@17
ready=0
for _ in $(seq 1 30); do
  if pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" != 1 ]]; then
  echo "PostgreSQL 没有在 127.0.0.1:5432 就绪" >&2
  exit 1
fi

if [[ "$(psql -h 127.0.0.1 -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='ai4s'")" != "1" ]]; then
  createdb -h 127.0.0.1 ai4s
fi

set -a
# shellcheck disable=SC1091
source .env
set +a
export NODE_ENV=production
export API_HOST=127.0.0.1
export WEB_HOST=127.0.0.1
export API_PORT="${API_PORT:-3001}"
export WEB_PORT="${WEB_PORT:-3000}"

node scripts/migrate.ts
node scripts/seed.ts

psql -h 127.0.0.1 -d ai4s -v ON_ERROR_STOP=1 -c \
  "UPDATE budgets SET per_minute=15, per_hour=750, per_day=750, updated_at=now() WHERE service='llm'"
budget="$(psql -h 127.0.0.1 -d ai4s -tAc "SELECT per_minute || ',' || per_hour || ',' || per_day FROM budgets WHERE service='llm'")"
if [[ "$budget" != "15,750,750" ]]; then
  echo "llm 预算没有写成 15,750,750，当前是 ${budget}。不启动模型调用。" >&2
  exit 1
fi

# 预算已经落在库里，这时才允许抓取和调用。已在环境里的值优先于 .env。
export COLLECT_ENABLED=true
export MODEL_CALLS_ENABLED=true

write_pid_and_run() {
  local name="$1" pid status=0
  pid="$(board_pid "$name")" || status=$?
  if [[ "$status" == 0 ]]; then
    echo "$name 已在运行（pid ${pid}）"
    return
  fi
  # 认不准时不起第二份：worker 不占端口，重复了也不会报错，同一件事会做两遍。
  [[ "$status" == 1 ]] || exit 1
  # 上一代停止时没清完的子进程，先清掉再起新的；新的起来后停止脚本只认新一代，旧的就没人管了。
  if ! board_clear_leftover "$name"; then
    echo "$name 上一代的子进程清不掉，先处理再启动。" >&2
    exit 1
  fi
  # shellcheck disable=SC2046
  set -- $(board_cmd "$name")
  pid="$(python3 - "$name" "$@" <<'PY'
import subprocess, sys
name, *cmd = sys.argv[1:]
log = open(f"logs/{name}.log", "ab", buffering=0)
proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
print(proc.pid)
PY
)"
  # 连启动时刻一起记，以后按它认进程，防止 pid 被别的同名进程重用。
  board_record "$name" "$pid"
  echo "$name pid ${pid}"
}

write_pid_and_run proxy
# 这台 Mac 的系统 DNS 是 fake-ip。代理还没听上就启动采集，公网信源会被当成内网地址拒绝。
proxy_port="${CONNECT_PROXY_PORT:-8899}"
proxy_ready=0
for _ in $(seq 1 25); do
  if lsof -nP -iTCP:"${proxy_port}" -sTCP:LISTEN >/dev/null 2>&1; then
    proxy_ready=1
    break
  fi
  sleep 0.2
done
if [[ "$proxy_ready" != 1 ]]; then
  echo "本机代理没有在 127.0.0.1:${proxy_port} 监听。不继续启动。" >&2
  exit 1
fi

write_pid_and_run api
write_pid_and_run worker
write_pid_and_run web

echo "AI4S 看板：http://127.0.0.1:${WEB_PORT}"
echo "停止：双击 stop.command"
