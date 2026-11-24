#!/usr/bin/env bash
set -euo pipefail

PORT="${1:-3003}"
BASE_URL="http://127.0.0.1:${PORT}"
TEST_IP="198.51.100.$((RANDOM % 200 + 10))"

echo "=== Verifying HTTP Rate Limiting against ${BASE_URL} for IP ${TEST_IP} ==="

COUNT_200=0
COUNT_429=0
COUNT_OTHER=0

for i in $(seq 1 65); do
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" -H "X-Forwarded-For: ${TEST_IP}" "${BASE_URL}/api/cf/tourist")
  if [ "$STATUS" -eq 200 ]; then
    COUNT_200=$((COUNT_200 + 1))
  elif [ "$STATUS" -eq 429 ]; then
    COUNT_429=$((COUNT_429 + 1))
  else
    COUNT_OTHER=$((COUNT_OTHER + 1))
  fi
done

echo "Results across 65 rapid requests:"
echo "  HTTP 200: ${COUNT_200}"
echo "  HTTP 429: ${COUNT_429}"
echo "  Other:    ${COUNT_OTHER}"

if [ "${COUNT_429}" -gt 0 ]; then
  echo "[PASS] Rate limit successfully engaged (returned HTTP 429 on overflow)"
  exit 0
else
  echo "[FAIL] Rate limit did not engage! Zero 429 responses received."
  exit 1
fi
