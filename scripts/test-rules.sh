#!/usr/bin/env bash
#
# Runs the Firestore rules tests and fails unless every one of them passed.
# Vitest alone exits 0 when tests are skipped, and these skip themselves when
# FIRESTORE_EMULATOR_HOST is unset. Run it as `npm run test:rules`.

# Also stops here if Vitest itself exits non-zero, whatever the counts say.
set -euo pipefail

report="$(mktemp)"
trap 'rm -f "$report"' EXIT

vitest run src/test/firestore-rules.test.ts \
  --reporter=default --reporter=json --outputFile.json="$report"

node -e '
  const { numTotalTests: total, numPassedTests: passed } = JSON.parse(
    require("fs").readFileSync(process.argv[1], "utf8"),
  );
  if (!(total > 0 && passed === total)) {
    console.error(`Rules tests: ${passed} of ${total} passed. None may be skipped.`);
    console.error("Is the Firestore emulator running, with FIRESTORE_EMULATOR_HOST set?");
    process.exit(1);
  }
  console.log(`Rules tests: all ${total} passed, none skipped.`);
' "$report"
