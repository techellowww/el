#!/usr/bin/env bash
# Runs the browser suites (Playwright + installed Chrome) against http://localhost:3100 on the QA copy.
# Usage: bash qa/run-ui.sh [script ...]
cd "$(dirname "$0")/ui" || exit 1
. ../api/env.sh
case "$DATABASE_URL" in *el_app_qa*) ;; *) echo "refusing: not the QA database"; exit 1;; esac
# QA_BROWSER=firefox: the installed Firefox, logs in results/firefox/ (suites that support it)
OUTDIR=../results; [ "$QA_BROWSER" = firefox ] && OUTDIR=../results/firefox
mkdir -p "$OUTDIR"
scripts=${*:-"e2e_admin e2e_emp e2e_proposal calui3 switchui chatui subui timerui deviceui addclientui dateui caltimeui timesummaryui mailui docui optionsui authui formsui publicui dashui xssui sweep"}
for s in $scripts; do
  node "$s.js" > "$OUTDIR/ui-$s.log" 2>&1
  printf "%-14s %4s pass %4s fail  %s\n" "$s" "$(grep -cE '^PASS| OK$' $OUTDIR/ui-$s.log)" "$(grep -cE '^FAIL|^CRASH| (BAD|FAIL)$' $OUTDIR/ui-$s.log)" "$(tail -1 $OUTDIR/ui-$s.log | cut -c1-60)"
done
