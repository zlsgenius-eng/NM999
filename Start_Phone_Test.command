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
QR_FILE=""

cleanup() {
  if [[ -n "$TUNNEL_PID" ]]; then
    kill "$TUNNEL_PID" >/dev/null 2>&1 || true
  fi
  if [[ "$STARTED_BACKEND" == "1" && -n "$BACKEND_PID" ]]; then
    kill "$BACKEND_PID" >/dev/null 2>&1 || true
  fi
  if [[ -n "$QR_FILE" ]]; then
    rm -f "$QR_FILE"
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

printf '%s' "$PHONE_URL" | pbcopy 2>/dev/null || true
QR_FILE="$PROJECT_DIR/手机扫码.png"
ENCODED_URL="$("$BACKEND_DIR/.venv/bin/python" -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$PHONE_URL")"
if curl --max-time 15 --fail --silent --show-error \
  "https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=12&data=${ENCODED_URL}" \
  -o "$QR_FILE" 2>/dev/null; then
  open "$QR_FILE" >/dev/null 2>&1 || true
fi

echo ""
echo "================================================"
echo "  已成功准备好！不要关闭这个窗口"
echo "================================================"
echo ""
if [[ -s "$QR_FILE" ]]; then
  echo "电脑上已经自动弹出一张二维码图片。"
  echo ""
  echo "最简单的操作："
  echo "1. 打开手机自带的“相机”。"
  echo "2. 把镜头对准电脑上的二维码。"
  echo "3. 手机屏幕上会出现一个网址，点它。"
  echo "4. 页面打开后点击“开始体态检测”，相机权限选“允许”。"
  echo "5. 点击“校准竖直”，如果手机询问“运动与方向/动作与方向”，选“允许”。"
  echo ""
  echo "如果二维码没有弹出来，请手动打开下面地址："
  echo "$PHONE_URL"
else
echo "手机操作："
echo "1. 确保手机可以上网（Wi-Fi 或流量都可以）。"
echo "2. 打开手机上的 Safari 或 Chrome 浏览器。"
echo "3. 点击地址栏，长按并粘贴；也可以手动输入下面地址："
echo ""
echo "   $PHONE_URL"
echo ""
echo "4. 打开后点击“开始体态检测”，相机权限选择“允许”。"
echo "5. 点击“校准竖直”，设备姿态权限也选择“允许”。"
echo ""
fi
echo "重要：测试期间不要关闭这个窗口。关闭窗口后，手机地址会失效。"
echo "免费测试地址大约 60 分钟内有效；如果过期，关闭窗口后重新双击本文件即可。"
echo "测试结束后，直接关闭这个窗口即可。"
echo ""
echo "================================================"

wait "$TUNNEL_PID"
