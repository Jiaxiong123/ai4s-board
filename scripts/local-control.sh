# start.command、stop.command 和 Mac 应用共用（source 进来，工作目录是仓库根）。只在本机用。

# 从访达或应用打开时没有终端的 PATH。node 在 nvm 里，用版本号最大的那一个；python3、psql 在 Homebrew 或系统里。
board_node_bin=""
board_best=""
for board_dir in "${HOME}/.nvm/versions/node/"v*; do
  [[ -x "${board_dir}/bin/node" ]] || continue
  board_ver="${board_dir##*/v}"
  if [[ -z "${board_best}" ]] || [[ "$(printf '%s\n%s\n' "${board_best}" "${board_ver}" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" == "${board_ver}" ]]; then
    board_best="${board_ver}"
    board_node_bin="${board_dir}/bin"
  fi
done
export PATH="${board_node_bin:+${board_node_bin}:}/opt/homebrew/bin:/usr/local/bin:/opt/homebrew/opt/postgresql@17/bin:/usr/local/opt/postgresql@17/bin:${PATH}"

board_cmd() {
  case "$1" in
    proxy) echo "node scripts/connect-proxy.mjs" ;;
    api) echo "node --env-file=.env apps/api/src/main.ts" ;;
    worker) echo "node --env-file=.env apps/worker/src/main.ts" ;;
    web) echo "node --env-file=.env apps/web/server.ts" ;;
  esac
}

# 仓库级互斥：两个启动、或启动和停止同时跑，会各认一遍 pid，多起或漏停进程。
# 内核文件锁挂在本脚本打开的 fd 9 上，所有拿着 fd 9 的进程都退出后释放：脚本被强杀、断电也不留残锁。
# 脚本里会继承 fd 9 的子进程（psql、迁移、brew、ps、lsof）都是跑完就退；长驻的 node 由 python 用 close_fds 拉起，不继承。
# 文件名不用旧版的 control.lock：旧版那是个目录，可能残留。
board_lock() {
  local code=0
  mkdir -p logs
  command -v python3 >/dev/null || { echo "找不到 python3，没法加锁。" >&2; exit 1; }
  exec 9>>logs/control.flock
  python3 -c '
import errno, fcntl, sys
try:
    fcntl.flock(9, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError as e:
    sys.exit(3 if e.errno in (errno.EAGAIN, errno.EWOULDBLOCK) else 4)
' || code=$?
  if [[ "$code" == 3 ]]; then
    echo "另一个启动或停止正在进行，等它结束再试。" >&2
    exit 1
  fi
  if [[ "$code" != 0 ]]; then
    echo "加锁失败（python3 退出码 ${code}）。" >&2
    exit 1
  fi
}

board_cwd() {
  lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p'
}

board_started() {
  # 固定英文和 UTC：终端和访达的时区设置可能不同。ps 会在前后补空格对齐列，去掉，免得 read 读回来时对不上。
  LC_ALL=C TZ=UTC0 ps -p "$1" -o lstart= 2>/dev/null | sed 's/^ *//; s/ *$//'
}

# 记下进程：pid 写进 logs/<名字>.pid（格式不变，旧版应用也能读），启动时刻写进 logs/<名字>.started。
board_record() {
  board_started "$2" > "logs/$1.started" && echo "$2" > "logs/$1.pid"
}

# pid 文件记的进程还在，并且是本仓库启动的：命令完全一致；启动时刻和记下的一样；
# 查得到工作目录的，还必须是本仓库。没记启动时刻（旧版启动的）又查不到目录的，认不准，算不是。只读，不改文件。
# 返回 0：在跑（打印 pid）；1：没在跑或不是本仓库的；2：记录文件在但读不了（不能当成停了）。
board_running() {
  local pidfile="logs/$1.pid" cmd p started="" dir
  cmd="$(board_cmd "$1")"
  [[ -f "$pidfile" ]] || return 1
  p="$(cat "$pidfile")" || return 2
  if [[ -f "logs/$1.started" ]]; then
    started="$(cat "logs/$1.started")" || return 2
  fi
  [[ "$p" =~ ^[0-9]+$ ]] || return 1
  [[ "$(ps -p "$p" -o command= 2>/dev/null)" == "$cmd" ]] || return 1
  if [[ -n "$started" ]]; then
    [[ "$(board_started "$p")" == "$started" ]] || return 1
  fi
  dir="$(board_cwd "$p")"
  if [[ "$dir" == /* ]]; then
    [[ "$dir" == "$(pwd -P)" ]] || return 1
  else
    [[ -n "$started" ]] || return 1
  fi
  echo "$p"
}

# 这个仓库里正在跑的 $1（proxy/api/worker/web）的 pid。先信 pid 文件（board_running）；
# 不对，就按命令和工作目录找，找到唯一一个就补写 pid 文件。调用方要先拿 board_lock。
# 返回 0：打印 pid；1：确实没在跑；2：认不准（几份同时在跑、有同命令的进程查不到目录，或补写失败），原因写到 stderr。
board_pid() {
  local name="$1" cmd p dir found="" unsure="" s=0
  board_running "$name" || s=$?
  [[ "$s" == 0 ]] && return 0
  if [[ "$s" == 2 ]]; then
    echo "${name}：读不了 logs/${name}.pid 或 logs/${name}.started。" >&2
    return 2
  fi
  cmd="$(board_cmd "$name")"
  for p in $(pgrep -f -- "${cmd##* }" || true); do
    [[ "$(ps -p "$p" -o command= 2>/dev/null)" == "$cmd" ]] || continue
    dir="$(board_cwd "$p")"
    # 别的仓库（比如同样基于 AIHOT 的项目）跑着同样的命令，目录不同，不算。
    if [[ "$dir" == "$(pwd -P)" ]]; then
      found="${found:+${found} }${p}"
    elif [[ "$dir" != /* ]]; then
      unsure="${unsure:+${unsure} }${p}"
    fi
  done
  if [[ -n "$found" && "$found" != *" "* && -z "$unsure" ]]; then
    if ! board_record "$name" "$found"; then
      echo "${name}：找到了原来的进程 ${found}，但写不进 logs/${name}.pid。" >&2
      return 2
    fi
    echo "${name}：pid 文件丢了或不对，找回原来的进程 ${found}" >&2
    echo "$found"
    return 0
  fi
  [[ -z "$found" && -z "$unsure" ]] && return 1
  echo "${name}：认不准哪个是这个仓库的进程（同命令的有 ${found}${found:+ }${unsure}）。确认后手动停掉多余的，或运行 scripts/local-control.sh 里的 board_record ${name} <pid> 记下对的那个。" >&2
  return 2
}

# 停止时组里的子进程记在 logs/<名字>.leftover（pid 和启动时刻）：发停止信号前就记，主进程退出后再更新。
# 上次停止被打断或没清完，停止和启动这个组件前都先接着清，只认启动时刻对得上的。调用方要确认主进程已经不在。
board_clear_leftover() {
  local file="logs/$1.leftover" m started left=""
  [[ -f "$file" ]] || return 0
  # 记录读不了时不能当成清完了删掉：里面的进程可能还在。
  if [[ ! -r "$file" ]]; then
    echo "$1：读不了 ${file}。" >&2
    return 1
  fi
  while read -r m started; do
    [[ -n "$m" && "$(board_started "$m")" == "$started" ]] || continue
    kill -9 "$m" 2>/dev/null || true
    sleep 1
    [[ "$(board_started "$m")" == "$started" ]] && left="${left:+${left} }${m}"
  done < "$file"
  if [[ -n "$left" ]]; then
    echo "$1 上次留下的子进程还在：${left}" >&2
    return 1
  fi
  rm -f "$file"
}
