#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
label=local.taskplanner.bridge
entry="${0:A:h}/server.cjs"
[[ -f "$entry" ]] || entry="$HOME/Library/Application Support/TaskPlanner/server.cjs"
[[ -f "$entry" ]] || { echo 'Không tìm thấy Task Planner Bridge.'; exit 1; }
if ! launchctl list "$label" >/dev/null 2>&1; then
  launchctl submit -l "$label" -- "$(command -v node)" "$entry"
fi
for i in {1..30}; do
  if curl --noproxy '*' -fsS --max-time 1 http://127.0.0.1:19431/ 2>/dev/null | grep -q 'Task Planner Bridge'; then
    if [[ "${1:-}" != "--start-only" ]]; then open http://127.0.0.1:19431/; fi
    exit 0
  fi
  sleep 0.3
done
echo 'Không mở được bridge. Kiểm tra cổng 19431 và quyền đọc server.cjs.'
exit 1
