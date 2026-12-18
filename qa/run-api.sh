#!/usr/bin/env bash
# Runs every API suite against the QA copy (el_app_qa) served on http://localhost:3100.
# Usage: bash qa/run-api.sh [suite ...]   e.g. bash qa/run-api.sh crud timer
cd "$(dirname "$0")/api" || exit 1
. ./env.sh
case "$DATABASE_URL" in *el_app_qa*) ;; *) echo "refusing: not the QA database"; exit 1;; esac
mkdir -p ../results
suites=${*:-"login switch active subtask team access calaccess calaccess2 timer security links features meeting chatperf socketconv chatfull gaps slowdb audit crud"}
for s in $suites; do
  node "$s.test.js" > "../results/$s.log" 2>&1
  printf "%-12s %4s pass %4s fail\n" "$s" "$(grep -c '^PASS' ../results/$s.log)" "$(grep -c '^FAIL' ../results/$s.log)"
done
