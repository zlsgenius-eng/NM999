#!/bin/zsh
# Align phone test launcher
setopt NULL_GLOB

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$PROJECT_DIR/backend"
UVICORN="$BACKEND_DIR/.venv/bin/uvicorn"
LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/align-phone-test.XXXXXX")"
BACKEND_PID=""
TUNNEL_PID=""
API_PORT=""
STARTED_BACKEND="0"

cleanup() {
  if [[ -n "$TUNNEL_PID" ]]; then
    kill "$TUNNEL_PID" >/dev/null 2>&1 || true
  fi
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
echo "       Align 体态评估 · 手机测试启动器"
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

echo "分析服务已准备好。"

echo "正在生成手机测试地址，请稍等..."

ssh -T -p 443 \
  -o StrictHostKeyChecking=no \
  -o UserKnownHostsFile=/dev/null \
  -o ServerAliveInterval=30 \
  -o ExitOnForwardFailure=yes \
  -R "0:127.0.0.1:${API_PORT}" \
  a.pinggy.io >"$LOG_DIR/tunnel.log" 2>&1 &
TUNNEL_PID="$!"

PHONE_URL=""
for _ in {1..60}; do
  PHONE_URL="$(grep -Eo 'https://[A-Za-z0-9.-]+\.(pinggy-free\.link|pinggy\.net)' "$LOG_DIR/tunnel.log" 2>/dev/null | head -n 1)"
  if [[ -n "$PHONE_URL" ]]; then
    break
  fi
  if ! kill -0 "$TUNNEL_PID" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if [[ -z "$PHONE_URL" ]]; then
  echo "手机测试地址生成失败。错误信息如下："
  tail -n 16 "$LOG_DIR/tunnel.log" 2>/dev/null || true
  echo ""
  echo "请检查电脑网络，关闭这个窗口后重新双击本文件。"
  pause_before_close
  exit 1
fi

CONTROL_URL="${PHONE_URL}/?pc=1#control"
printf '%s' "$CONTROL_URL" | pbcopy 2>/dev/null || true
open "$CONTROL_URL" >/dev/null 2>&1 || true

echo ""
echo "================================================"
echo "  已成功准备好！不要关闭这个窗口"
echo "================================================"
echo ""
echo "电脑浏览器已经自动打开“电脑控制台”，页面上会显示配对二维码。"
echo ""
echo "最简单的操作："
echo "1. 打开手机自带的“相机”或微信“扫一扫”。"
echo "2. 扫描电脑控制台上的二维码。"
echo "3. 手机打开采集页后保持页面开启。"
echo "4. 回到电脑控制台，即可看到手机角度、入框、关键点和稳定数值。"
echo "5. 在电脑上点击“开启手机相机”“校准手机竖直”“立即拍摄并分析”。"
echo ""
echo "如果电脑浏览器没有自动打开，请手动打开："
echo "$CONTROL_URL"
echo ""
echo "重要：测试期间不要关闭这个窗口。关闭窗口后，手机地址会失效。"
echo "免费测试地址大约 60 分钟内有效；如果过期，关闭窗口后重新双击本文件即可。"
echo "测试结束后，直接关闭这个窗口即可。"
echo ""
echo "================================================"

wait "$TUNNEL_PID"
