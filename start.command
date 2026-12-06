#!/bin/bash
# 双击启动 AI4S 看板：本机 Postgres、迁移、信源、预算确认，然后在后台跑网站、接口和采集。
# 只监听 127.0.0.1。模型调用在确认 llm 预算为每分钟 15、每小时和每天 750 之后才打开。
# 750 而不是 900：免费模型账号每天的次数有限，还要留给别的用途（2026-12-06 定）。
set -euo pipefail
cd "$(dirname "$0")"
# 从访达打开应用时没有终端的 PATH。node 在 nvm 里，用版本号最大的那一个。
node_bin=""
best=""
for dir in "${HOME}/.nvm/versions/node/"v*; do
  [[ -x "${dir}/bin/node" ]] || continue
  ver="${dir##*/v}"
  if [[ -z "${best}" ]] || [[ "$(printf '%s\n%s\n' "${best}" "${ver}" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" == "${ver}" ]]; then
    best="${ver}"
    node_bin="${dir}/bin"
  fi
done
export PATH="${node_bin:+${node_bin}:}/opt/homebrew/bin:/usr/local/bin:/opt/homebrew/opt/postgresql@17/bin:/usr/local/opt/postgresql@17/bin:${PATH}"
mkdir -p logs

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
  local name="$1"
  shift
  local pidfile="logs/${name}.pid"
  # 重启电脑后旧 pid 可能归了别的程序，所以连命令一起核对。
  if [[ -f "$pidfile" ]] && ps -p "$(cat "$pidfile")" -o command= | grep -qF -- "${*: -1}"; then
    echo "$name 已在运行（pid $(cat "$pidfile")）"
    return
  fi
  python3 - "$name" "$@" <<'PY'
import subprocess, sys
name, *cmd = sys.argv[1:]
log = open(f"logs/{name}.log", "ab", buffering=0)
proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
open(f"logs/{name}.pid", "w").write(str(proc.pid))
print(f"{name} pid {proc.pid}")
PY
}

write_pid_and_run proxy node scripts/connect-proxy.mjs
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

write_pid_and_run api node --env-file=.env apps/api/src/main.ts
write_pid_and_run worker node --env-file=.env apps/worker/src/main.ts
write_pid_and_run web node --env-file=.env apps/web/server.ts

echo "AI4S 看板：http://127.0.0.1:${WEB_PORT}"
echo "停止：双击 stop.command"
