#!/usr/bin/env bash
# CSV of the top N biggest files in history, one row per branch/tag that reaches each file.
# Run from a FULL (unshallowed) clone, in Git Bash.
# Usage: ./top-blobs-by-branch.sh [N] > report.csv
set -euo pipefail

N="${1:-10}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

if [ -f "$(git rev-parse --git-dir)/shallow" ]; then
  echo "WARNING: repo is still shallow - results will be incomplete." >&2
fi

# 1. Top N blobs by packed (on-disk) size: oid <TAB> packed_bytes <TAB> path
git rev-list --objects --all \
  | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize:disk) %(rest)' \
  | awk '$1=="blob"' \
  | sort -k3,3nr \
  | awk '!seen[$2]++' \
  | head -n "$N" \
  | awk '{oid=$2; d=$3; $1=$2=$3=""; sub(/^ +/,""); print oid "\t" d "\t" $0}' \
  > "$TMP/top.tsv"

# 2. For every remote branch and tag, record which of those blobs it reaches: oid <TAB> ref
git for-each-ref --format='%(refname)' refs/remotes refs/tags \
  | grep -v '/HEAD$' \
  | sed -e 's|^refs/remotes/||' -e 's|^refs/tags/|tag:|' \
  | while read -r ref; do
      git rev-list --objects "${ref#tag:}" \
        | awk -v ref="$ref" 'NR==FNR{want[$1]=1;next} ($1 in want) && !s[$1]++ {print $1 "\t" ref}' "$TMP/top.tsv" -
    done > "$TMP/refs.tsv"

# 3. CSV: file,size_mb,branch (in size order)
echo "file,size_mb,branch"
awk -F'\t' '
  function q(s) { gsub(/"/, "\"\"", s); return "\"" s "\"" }
  NR==FNR { refs[$1] = refs[$1] SUBSEP $2; next }
  {
    n = split(substr(refs[$1], 2), r, SUBSEP)
    if (n == 0) { r[1] = "(none)"; n = 1 }
    for (i = 1; i <= n; i++) printf "%s,%.1f,%s\n", q($3), $2/1048576, q(r[i])
  }' "$TMP/refs.tsv" "$TMP/top.tsv"
