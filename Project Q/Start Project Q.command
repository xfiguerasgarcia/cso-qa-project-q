#!/bin/zsh

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
NODE_BIN="/Users/xavi.figueras/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
LOG_DIR="$PROJECT_DIR/logs"
LOG_FILE="$LOG_DIR/project-q.log"

cd "$PROJECT_DIR" || exit 1

if [ ! -x "$NODE_BIN" ]; then
  echo "Node runtime was not found at:"
  echo "$NODE_BIN"
  echo
  echo "Install Node.js from https://nodejs.org or ask Codex to refresh this launcher."
  read "unused?Press Enter to close this window."
  exit 1
fi

# Restart only prior Project Q server processes. This prevents a new launch
# from moving to 3001/3002 while the browser remains on stale localhost:3000.
for PORT_TO_CHECK in {3000..3019}; do
  for PID_TO_CHECK in $(lsof -tiTCP:"$PORT_TO_CHECK" -sTCP:LISTEN 2>/dev/null); do
    PROCESS_COMMAND=$(ps -p "$PID_TO_CHECK" -o command= 2>/dev/null)
    PROCESS_CWD=$(lsof -a -p "$PID_TO_CHECK" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    if [[ "$PROCESS_COMMAND" == *"server.mjs"* && "$PROCESS_CWD" == "$PROJECT_DIR" ]]; then
      echo "Stopping previous Project Q server on port $PORT_TO_CHECK..."
      kill "$PID_TO_CHECK" 2>/dev/null
    fi
  done
done

echo "Starting Project Q..."
echo
echo "Opening http://localhost:3000"
echo "Keep this window open while using the website."
mkdir -p "$LOG_DIR"
echo "Request logs appear below and are also saved to:"
echo "$LOG_FILE"
echo

open "http://localhost:3000"
setopt pipefail
"$NODE_BIN" server.mjs 2>&1 | tee -a "$LOG_FILE"

echo
read "unused?Project Q stopped. Press Enter to close this window."
