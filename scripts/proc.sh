#!/bin/bash
# npm run proc [name]: what is running, safely. Process ids, CPU, age and the program NAME only: never arguments or environments
# (on macOS those carry session tokens and secrets; see docs/SECURITY_REVIEW.md "Local session token").
ps -Ao pid,pcpu,etime,comm | awk -v pat="${1:-}" 'NR==1 || pat=="" || index(tolower($0), tolower(pat))' | sed -E 's#(/[^/ ]+)+/([^/ ]+)$#\2#' | head -40
