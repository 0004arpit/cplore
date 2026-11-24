#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:3003}"
# Strip trailing slash
BASE_URL="${BASE_URL%/}"

echo "================================================================="
echo "CpLore — Post-Deployment Verification Suite"
echo "Target Base URL: ${BASE_URL}"
echo "================================================================="

FAILED=0

pass() {
  echo -e "\e[32m[PASS]\e[0m $1"
}

fail() {
  echo -e "\e[31m[FAIL]\e[0m $1: $2"
  FAILED=$((FAILED + 1))
}

# 1. Security Headers on Homepage
echo ""
echo "--- 1. Security Headers Check ---"
HEADERS_FILE=$(mktemp)
curl -s -I "${BASE_URL}/" > "${HEADERS_FILE}"

if grep -iq "content-security-policy:" "${HEADERS_FILE}"; then
  pass "Content-Security-Policy header present"
else
  fail "CSP" "Missing Content-Security-Policy header"
fi

if grep -iq "x-content-type-options: nosniff" "${HEADERS_FILE}"; then
  pass "X-Content-Type-Options: nosniff present"
else
  fail "X-Content-Type-Options" "Missing or invalid nosniff header"
fi

if grep -iq "x-frame-options: DENY" "${HEADERS_FILE}"; then
  pass "X-Frame-Options: DENY present"
else
  fail "X-Frame-Options" "Missing or invalid X-Frame-Options header"
fi

if grep -iq "referrer-policy:" "${HEADERS_FILE}"; then
  pass "Referrer-Policy header present"
else
  fail "Referrer-Policy" "Missing Referrer-Policy header"
fi
rm -f "${HEADERS_FILE}"

# 2. Public Pages Check
echo ""
echo "--- 2. Public Pages Check ---"
STATUS_HOME=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/")
if [ "$STATUS_HOME" -eq 200 ]; then
  pass "Homepage / returns HTTP 200"
else
  fail "Homepage /" "Expected HTTP 200, got ${STATUS_HOME}"
fi

STATUS_CONTESTS=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/contests")
if [ "$STATUS_CONTESTS" -eq 200 ]; then
  pass "Contests calendar /contests returns HTTP 200"
else
  fail "Contests /contests" "Expected HTTP 200, got ${STATUS_CONTESTS}"
fi

STATUS_404=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/non-existent-page-$(date +%s)")
if [ "$STATUS_404" -eq 404 ]; then
  pass "404 page returns HTTP 404"
else
  fail "404 page" "Expected HTTP 404, got ${STATUS_404}"
fi

# 3. Public ICS Calendar Feed Check
echo ""
echo "--- 3. Public .ics Calendar Feed Check ---"
ICS_OUT=$(curl -s "${BASE_URL}/api/ics/all.ics")
if echo "${ICS_OUT}" | grep -q "BEGIN:VCALENDAR" && echo "${ICS_OUT}" | grep -q "PRODID:-//CpLore//"; then
  pass "ICS Feed /api/ics/all.ics contains valid VCALENDAR and CpLore PRODID"
else
  fail "ICS Feed" "Output did not match expected RFC 5545 format"
fi

# 4. Protected API Route Gates (401 Unauthorized for Unauthenticated Guests)
echo ""
echo "--- 4. Protected API Route Gates (Auth Checks) ---"
PROTECTED_ROUTES=(
  "GET /api/account/profile"
  "POST /api/account/profile"
  "GET /api/account/export"
  "POST /api/account/delete"
  "GET /api/notes"
  "POST /api/notes"
  "GET /api/presets"
  "POST /api/presets"
  "DELETE /api/presets"
  "POST /api/handle/challenge"
  "POST /api/handle/verify"
  "POST /api/handle/unlink"
  "POST /api/telegram/link-token"
  "POST /api/telegram/unlink"
)

for ENTRY in "${PROTECTED_ROUTES[@]}"; do
  METHOD=$(echo "$ENTRY" | cut -d ' ' -f 1)
  ENDPOINT=$(echo "$ENTRY" | cut -d ' ' -f 2)
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -X "${METHOD}" "${BASE_URL}${ENDPOINT}")
  # When no CSRF origin is provided or unauthenticated, should return 401 or 403
  if [ "$CODE" -eq 401 ] || [ "$CODE" -eq 403 ]; then
    pass "${METHOD} ${ENDPOINT} gated with HTTP ${CODE}"
  else
    fail "${METHOD} ${ENDPOINT}" "Expected 401/403, got ${CODE}"
  fi
done

# 5. Cron Endpoints Authentication Gate
echo ""
echo "--- 5. Cron Endpoints Authentication Gate ---"
CRON_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE_URL}/api/cron/tick")
if [ "$CRON_CODE" -eq 401 ]; then
  pass "POST /api/cron/tick without Bearer token rejected with 401"
else
  fail "POST /api/cron/tick" "Expected 401 without Bearer token, got ${CRON_CODE}"
fi

# 6. CSRF Origin Protection Check
echo ""
echo "--- 6. CSRF Origin Protection Check ---"
CSRF_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  -H "Origin: https://malicious-attacker-website.com" \
  -H "Content-Type: application/json" \
  -d '{"handle":"tourist"}' \
  "${BASE_URL}/api/handle/challenge")

if [ "$CSRF_CODE" -eq 403 ]; then
  pass "POST with untrusted Origin rejected with HTTP 403 Forbidden"
else
  fail "CSRF Gate" "Expected HTTP 403 for untrusted Origin, got ${CSRF_CODE}"
fi

# 7. HTTP 429 Rate Limit Verification (Burst Loop)
echo ""
echo "--- 7. HTTP 429 Rate Limit Burst Check ---"
BURST_IP="198.51.100.$((RANDOM % 200 + 10))"
BURST_429_COUNT=0
for i in $(seq 1 65); do
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -H "X-Forwarded-For: ${BURST_IP}" "${BASE_URL}/api/cf/tourist")
  if [ "$CODE" -eq 429 ]; then
    BURST_429_COUNT=$((BURST_429_COUNT + 1))
  fi
done

if [ "$BURST_429_COUNT" -gt 0 ]; then
  pass "Rate limit successfully engaged on rapid burst (received ${BURST_429_COUNT} HTTP 429s)"
else
  fail "Rate Limit Burst" "Expected HTTP 429 responses on 65 rapid requests, got 0"
fi

# 8. Spoof Header Resistance Check (Rotating Edge Headers)
echo ""
echo "--- 8. Edge Header Spoofing Resistance Check ---"
SPOOF_429_COUNT=0
for i in $(seq 1 65); do
  FAKE_IP="203.0.113.$((i % 250 + 1))"
  CODE=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "X-Vercel-IP: ${FAKE_IP}" \
    -H "CF-Connecting-IP: ${FAKE_IP}" \
    -H "X-Real-IP: ${FAKE_IP}" \
    "${BASE_URL}/api/cf/tourist")
  if [ "$CODE" -eq 429 ]; then
    SPOOF_429_COUNT=$((SPOOF_429_COUNT + 1))
  fi
done

if [ "$SPOOF_429_COUNT" -gt 0 ]; then
  pass "Spoofed edge headers resisted: requests still throttled with HTTP 429 (${SPOOF_429_COUNT} 429s)"
else
  fail "Header Spoofing" "Attacker successfully evaded rate limiting by rotating edge headers"
fi

# 9. Summary
echo ""
echo "================================================================="
if [ "$FAILED" -eq 0 ]; then
  echo -e "\e[32mALL POST-DEPLOYMENT CHECKS PASSED!\e[0m"
  echo "Target environment at ${BASE_URL} is fully operational and compliant."
  exit 0
else
  echo -e "\e[31m${FAILED} CHECK(S) FAILED!\e[0m"
  exit 1
fi
