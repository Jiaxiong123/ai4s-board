#!/bin/bash
# 停止 start.command 拉起的网站、接口和采集。不停止 PostgreSQL。
set -euo pipefail
cd "$(dirname "$0")"
# PATH、仓库级锁、认进程，和 start.command 共用一份。
# shellcheck disable=SC1091
source scripts/local-control.sh
board_lock
failed=0
for name in web worker api proxy; do
  status=0
  pid="$(board_pid "$name")" || status=$?
  # 认不准时什么都不杀：主进程可能还在收尾，记录里的子进程（比如 pg_dump）不能先被强行结束。
  if [[ "$status" == 2 ]]; then
    failed=1
    continue
  fi
  # 主进程还在（比如上次停止时它还在收尾），先不动它的子进程，走下面的正常流程；确认不在了才按记录清。
  # 旧残留没清掉时不动这个组件：再清出新残留会把旧记录盖掉。
  if [[ "$status" == 1 ]] && ! board_clear_leftover "$name"; then
    failed=1
    continue
  fi
  if [[ "$status" == 1 ]]; then
    echo "${name} 没在运行"
    rm -f "logs/${name}.pid" "logs/${name}.started"
    continue
  fi
  # 先只停主进程：worker 会把手上的任务（包括正在跑的备份 pg_dump）收尾，最长 470 秒
  # （packages/backend/src/jobs/queue.ts 的 STOP_TIMEOUT_MS）。整组一起发信号会把子进程当场打断。
  # 发信号前先记下组里其他成员：等待中被 Ctrl+C 打断、主进程随后退出，下次停止靠这份记录清子进程。
  for m in $(pgrep -g "$pid" || true); do
    [[ "$m" == "$pid" ]] || echo "$m $(board_started "$m")"
  done > "logs/${name}.leftover"
  kill "${pid}" 2>/dev/null || true
  for _ in $(seq 1 480); do
    ps -p "$pid" >/dev/null 2>&1 || break
    sleep 1
  done
  if ps -p "$pid" >/dev/null 2>&1; then
    echo "${name} pid ${pid} 8 分钟后还没退出。pid 文件留着，可以再停一次。" >&2
    failed=1
    continue
  fi
  # start.command 把每个进程放进自己的会话（进程组号就是它的 pid）。主进程走了还留下的子进程，再整组停掉，
  # 10 秒不退就强制结束。组里还有进程时这个组号不会被系统重用，所以这时按组号认是准的。
  if pgrep -g "$pid" >/dev/null 2>&1; then
    # 先把成员（连启动时刻）记下再清：中途被打断，下次停止会接着清。组空以后组号可能被重用，所以不记组号。
    for m in $(pgrep -g "$pid"); do echo "$m $(board_started "$m")"; done > "logs/${name}.leftover"
    rm -f "logs/${name}.pid" "logs/${name}.started"
    kill -- "-${pid}" 2>/dev/null || true
    for signal in TERM KILL; do
      if [[ "$signal" == KILL ]]; then
        kill -KILL -- "-${pid}" 2>/dev/null || true
      fi
      for _ in $(seq 1 10); do
        pgrep -g "$pid" >/dev/null 2>&1 || break 2
        sleep 1
      done
    done
    if pgrep -g "$pid" >/dev/null 2>&1; then
      echo "${name} 的子进程强制结束后还在：$(pgrep -g "$pid" | tr '\n' ' ')。已记下，再停一次会接着清。" >&2
      failed=1
      continue
    fi
  fi
  rm -f "logs/${name}.leftover"
  rm -f "logs/${name}.pid" "logs/${name}.started"
  echo "已停止 ${name} pid ${pid}"
done
if [[ "$failed" != 0 ]]; then
  echo "有进程没停掉，见上面。" >&2
  exit 1
fi
echo "PostgreSQL 仍在本机。要停掉它：brew services stop postgresql@17"
