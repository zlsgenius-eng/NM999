#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$PROJECT_DIR/backend"
VENV_DIR="$BACKEND_DIR/.venv"
PYTHON_BIN=""

cd "$PROJECT_DIR"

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
  echo "未找到 Python 3.11 或更高版本。"
  echo "请先从 https://www.python.org/downloads/ 安装 Python 3.12 或 3.13，再重新运行本脚本。"
  exit 1
fi

if [[ ! -d "$VENV_DIR" ]]; then
  echo "创建 Python 虚拟环境..."
  "$PYTHON_BIN" -m venv "$VENV_DIR"
fi

echo "安装后端依赖..."
"$VENV_DIR/bin/python" -m pip install --upgrade pip
"$VENV_DIR/bin/pip" install -r "$BACKEND_DIR/requirements-dev.txt"

echo "运行后端测试..."
(
  cd "$BACKEND_DIR"
  .venv/bin/python -m pytest tests -q
)

if command -v node >/dev/null 2>&1; then
  echo "运行 Web 纯函数测试..."
  (
    cd "$PROJECT_DIR/web"
    npm test
  )
else
  echo "未检测到 Node.js，跳过 Web 纯函数测试（不影响 Web 页面运行）。"
fi

echo ""
echo "安装完成。启动方式："
echo "  cd \"$BACKEND_DIR\""
echo "  .venv/bin/uvicorn app.main:app --reload --port 8000"
echo "然后打开 http://127.0.0.1:8000/"
