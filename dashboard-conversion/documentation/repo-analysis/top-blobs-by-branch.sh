#!/usr/bin/env bash
# CSV of the top N biggest files in history, one row per branch/tag that reaches each file.
# Run from a FULL (unshallowed) clone. Progress goes to stderr, CSV to stdout.
# Usage: bash top-blobs-by-branch.sh [N] > report.csv
set -euo pipefail

N="${1:-10}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

log() { printf '%s\n' "$*" >&2; }
elapsed() { local s=$((SECONDS - $1)); [ "$s" -ge 60 ] && echo "$((s / 60))m $((s % 60))s" || echo "${s}s"; }

START=$SECONDS

if [ -f "$(git rev-parse --git-dir)/shallow" ]; then
  log "WARNING: repo is still shallow - results will be incomplete."
fi

# 1. Top N blobs by packed (on-disk) size: oid <TAB> packed_bytes <TAB> path
log "[1/3] Scanning full history for the $N biggest files..."
T=$SECONDS
git rev-list --objects --all \
  | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize:disk) %(rest)' \
  | awk '$1=="blob"' \
  | sort -k3,3nr \
  | awk '!seen[$2]++' \
  | awk -v n="$N" 'NR<=n' \
  | awk '{oid=$2; d=$3; $1=$2=$3=""; sub(/^ +/,""); print oid "\t" d "\t" $0}' \
  > "$TMP/top.tsv"
log "$(awk -F'\t' -v t="$(elapsed "$T")" 'NR==1{printf "      done in %s - biggest: %s (%.1f MB)", t, $3, $2/1048576}' "$TMP/top.tsv")"

# 2. For every remote branch and tag, record which of those blobs it reaches: oid <TAB> ref
log "[2/3] Checking which branches/tags hold them..."
git for-each-ref --format='%(refname)' refs/remotes refs/tags \
  | awk '!/\/HEAD$/' \
  | sed -e 's|^refs/remotes/||' -e 's|^refs/tags/|tag:|' \
  > "$TMP/reflist.txt"
TOTAL=$(wc -l < "$TMP/reflist.txt" | tr -d ' ')
I=0
while read -r ref; do
  I=$((I + 1))
  printf '\r\033[K      %d/%d  %s' "$I" "$TOTAL" "$ref" >&2
  git rev-list --objects "${ref#tag:}" \
    | awk -v ref="$ref" 'NR==FNR{want[$1]=1;next} ($1 in want) && !s[$1]++ {print $1 "\t" ref}' "$TMP/top.tsv" -
done < "$TMP/reflist.txt" > "$TMP/refs.tsv"
printf '\r\033[K      %d/%d refs checked\n' "$I" "$TOTAL" >&2

# 3. CSV: file,size_mb,branch (in size order)
log "[3/3] Writing CSV..."
echo "file,size_mb,branch"
awk -F'\t' '
  function q(s) { gsub(/"/, "\"\"", s); return "\"" s "\"" }
  NR==FNR { refs[$1] = refs[$1] SUBSEP $2; next }
  {
    n = split(substr(refs[$1], 2), r, SUBSEP)
    if (n == 0) { r[1] = "(none)"; n = 1 }
    for (i = 1; i <= n; i++) printf "%s,%.1f,%s\n", q($3), $2/1048576, q(r[i])
  }' "$TMP/refs.tsv" "$TMP/top.tsv"

log "Done: $(wc -l < "$TMP/refs.tsv" | tr -d ' ') rows in $(elapsed "$START")"