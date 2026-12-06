#!/bin/bash
# 停止 start.command 拉起的网站、接口和采集。不停止 PostgreSQL。
set -euo pipefail
cd "$(dirname "$0")"
for name in web worker api proxy; do
  pidfile="logs/${name}.pid"
  if [[ ! -f "$pidfile" ]]; then
    echo "${name} 没有 pid 文件"
    continue
  fi
  pid="$(cat "$pidfile")"
  if ps -p "$pid" -o command= | grep -qE 'scripts/connect-proxy\.mjs|apps/(api|worker|web)/'; then
    # start.command 把进程放进自己的会话，停掉整组，避免子进程留下。
    kill -- "-${pid}" 2>/dev/null || kill "${pid}" 2>/dev/null || true
    echo "已停止 ${name} pid ${pid}"
  else
    echo "${name} 的 pid ${pid} 已经不在"
  fi
  rm -f "$pidfile"
done
echo "PostgreSQL 仍在本机。要停掉它：brew services stop postgresql@17"
