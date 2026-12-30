#!/bin/zsh
# Align 3D 动作镜像启动器：检查/启动后端，然后打开 3D 镜像页
setopt NULL_GLOB

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$PROJECT_DIR/backend"
UVICORN="$BACKEND_DIR/.venv/bin/uvicorn"
LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/align-mirror.XXXXXX")"
BACKEND_PID=""
API_PORT=""
STARTED_BACKEND="0"

cleanup() {
  if [[ "$STARTED_BACKEND" == "1" && -n "$BACKEND_PID" ]]; then
    kill "$BACKEND_PID" >/dev/null 2>&1 || true
  fi
  rm -rf "$LOG_DIR"
}
trap cleanup EXIT INT TERM

pause_before_close() {
  echo ""
  echo "按回车键关闭这个窗口..."
  read -r
}

backend_ready() {
  local port="$1"
  curl --max-time 1 --silent "http://127.0.0.1:${port}/api/v1/health" 2>/dev/null | grep -q '"status":"ok"'
}

port_is_free() {
  local port="$1"
  ! lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
}

clear
echo "================================================"
echo "       Align · 3D 动作镜像 启动器"
echo "================================================"
echo ""

if [[ ! -x "$UVICORN" ]]; then
  echo "首次运行，正在安装分析服务所需组件..."
  PYTHON_BIN=""
  for candidate in \
    python3.13 python3.12 python3.11 \
    "$HOME/.local/bin/python3.13" \
    "$HOME/.local/bin/python3.12" \
    "$HOME/.local/bin/python3.11" \
    "$HOME"/.workbuddy/binaries/python/versions/*/bin/python3; do
    if command -v "$candidate" >/dev/null 2>&1; then
      resolved="$(command -v "$candidate")"
    elif [[ -x "$candidate" ]]; then
      resolved="$candidate"
    else
      continue
    fi
    if "$resolved" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)' >/dev/null 2>&1; then
      PYTHON_BIN="$resolved"
      break
    fi
  done
  if [[ -z "$PYTHON_BIN" ]]; then
    echo "电脑上没有找到 Python 3.11 或更高版本。"
    echo "请先从 https://www.python.org/downloads/ 安装 Python 3.12 或 3.13，再重新双击本文件。"
    pause_before_close
    exit 1
  fi
  "$PYTHON_BIN" -m venv "$BACKEND_DIR/.venv"
  "$BACKEND_DIR/.venv/bin/python" -m pip install --upgrade pip
  if ! "$BACKEND_DIR/.venv/bin/pip" install -r "$BACKEND_DIR/requirements.txt"; then
    echo "组件下载失败，请检查电脑网络后重新双击本文件。"
    pause_before_close
    exit 1
  fi
fi

echo "正在准备分析服务..."

for candidate in 8000 8001 8002; do
  if backend_ready "$candidate"; then
    API_PORT="$candidate"
    break
  fi
done

if [[ -z "$API_PORT" ]]; then
  for candidate in 8000 8001 8002; do
    if port_is_free "$candidate"; then
      API_PORT="$candidate"
      break
    fi
  done
fi

if [[ -z "$API_PORT" ]]; then
  echo "8000～8002 端口都被占用，无法启动分析服务。"
  echo "请关闭其他正在运行的程序后再双击本文件。"
  pause_before_close
  exit 1
fi

if ! backend_ready "$API_PORT"; then
  (
    cd "$BACKEND_DIR" || exit 1
    exec "$UVICORN" app.main:app --host 127.0.0.1 --port "$API_PORT"
  ) >"$LOG_DIR/backend.log" 2>&1 &
  BACKEND_PID="$!"
  STARTED_BACKEND="1"

  for _ in {1..40}; do
    if backend_ready "$API_PORT"; then
      break
    fi
    sleep 0.25
  done
fi

if ! backend_ready "$API_PORT"; then
  echo "分析服务启动失败。错误信息如下："
  tail -n 12 "$LOG_DIR/backend.log" 2>/dev/null || true
  pause_before_close
  exit 1
fi

MIRROR_URL="http://127.0.0.1:${API_PORT}/#mirror"
open "$MIRROR_URL" >/dev/null 2>&1 || true

echo ""
echo "================================================"
echo "  已成功准备好！不要关闭这个窗口"
echo "================================================"
echo ""
echo "浏览器会自动打开“3D 动作镜像”页面。"
echo ""
echo "最简单的操作："
echo "1. 进入后是大画面，点右上角“全屏”可占满整个屏幕（Esc 退出）。"
echo "2. 在“人物模型”里切换彩色男孩、女孩、薄荷小人、橘猫或机器人。"
echo "3. 点击“演示动作”，先看 3D 人物自己跳舞。"
echo "4. 点击“用摄像头开始”，允许摄像头后站到画面里。"
echo "5. 你做动作（跳舞、抬腿、跳高、蹲下），3D 人物实时跟着动。"
echo ""
echo "如果浏览器没有自动打开，请手动打开："
echo "$MIRROR_URL"
echo ""
echo "重要：使用期间不要关闭这个窗口。"
echo "用完直接关闭这个窗口即可，服务会自动停止。"
echo ""
echo "================================================"

wait "$BACKEND_PID" 2>/dev/null || true
