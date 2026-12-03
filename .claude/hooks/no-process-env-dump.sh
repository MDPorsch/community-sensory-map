#!/bin/bash
# PreToolUse hook for the Bash tool: refuses commands that would print the ENVIRONMENT of running processes (or of this shell).
# On macOS `pgrep -fl`, `ps -E` and `ps ... eww` print each process's environment, and every process started from a Claude Code
# session inherits that session's local messaging token (CLAUDE_CODE_MESSAGING_TOKEN) and anything else exported: one such listing
# on 2 Dec 2026 put the token in a tool result. `npm run proc` lists names, ids and ages only.
# Input: the tool call as JSON on stdin. Exit 2 blocks the call and shows the message on stderr.
input="$(cat)"
cmd="$(printf '%s' "$input" | python3 -I -c 'import json,sys
try:
    print(json.load(sys.stdin).get("tool_input",{}).get("command",""))
except Exception:
    print("")')"
block() {
  echo "Blocked: this command would print process or shell environments, which can contain session tokens and secrets. Use \`npm run proc [name]\` (names, ids and ages only), or \`pgrep -f <pattern>\` without -l/-a for ids alone." >&2
  exit 2
}
# pgrep with -l or -a (names or full command lines, which on macOS include the environment)
printf '%s' "$cmd" | grep -Eq '(^|[;&|(`]|\$\()[[:space:]]*(sudo[[:space:]]+)?pgrep[[:space:]]+([^|;&]*[[:space:]])?-[A-Za-z]*[la][A-Za-z]*([[:space:]]|$)' && block
# ps that shows environment (-E, BSD e/ww) or full command lines (-o args/command)
printf '%s' "$cmd" | grep -Eq '(^|[;&|(`]|\$\()[[:space:]]*(sudo[[:space:]]+)?ps[[:space:]]+([^|;&]*[[:space:]])?(-[A-Za-z]*E[A-Za-z]*|-?[A-Za-z]*ww[A-Za-z]*|[A-Za-z]*e[A-Za-z]*ww[A-Za-z]*)([[:space:]]|$)' && block
printf '%s' "$cmd" | grep -Eq '(^|[;&|(`]|\$\()[[:space:]]*(sudo[[:space:]]+)?ps[[:space:]]+([^|;&]*[[:space:]])?-o[[:space:]]*[^|;&[:space:]]*(args|command|cmd|env)' && block
# printing the environment: printenv, a bare env, export -p, declare -x, set with no arguments, procargs, /proc environ
printf '%s' "$cmd" | grep -Eq '(^|[;&|(`]|\$\()[[:space:]]*(printenv|env|set|export[[:space:]]+-p|declare[[:space:]]+-x|compgen[[:space:]]+-e)[[:space:]]*($|[;&|)>`])' && block
printf '%s' "$cmd" | grep -Eq '(procargs|/environ|\bps[[:space:]]+eww|launchctl[[:space:]]+(print|procinfo|getenv))' && block
exit 0
