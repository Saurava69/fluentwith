#!/usr/bin/env bash
# Run database migrations against PRODUCTION.
#
# This script exists so you never accidentally migrate prod by running
# `npm run db:migrate` while .env.local happens to point at Neon. Source
# of truth for the prod connection is .env.production.local — kept
# separate from .env.local, gitignored, never auto-loaded by Next.
#
# Usage:
#   bash scripts/migrate-prod.sh
#
# Aborts immediately if .env.production.local is missing.

set -euo pipefail

PROD_ENV="$(dirname "$0")/../.env.production.local"

if [[ ! -f "$PROD_ENV" ]]; then
  echo "ERROR: $PROD_ENV not found." >&2
  echo "Copy your production secrets there before running migrations." >&2
  exit 1
fi

# Pull DATABASE_URL out of the prod env file. Tolerate quoted/unquoted
# values; abort if the key is missing.
PROD_DB_URL="$(grep -E '^DATABASE_URL=' "$PROD_ENV" | head -1 | sed -E 's/^DATABASE_URL=//; s/^"//; s/"$//')"

if [[ -z "$PROD_DB_URL" ]]; then
  echo "ERROR: DATABASE_URL not set in $PROD_ENV." >&2
  exit 1
fi

# Confirm before running. Production migrations are not undoable; a
# typed-out "yes" is cheap insurance.
echo
echo "About to run migrations against:"
echo "  $(echo "$PROD_DB_URL" | sed -E 's|://[^:]+:[^@]+@|://****:****@|')"
echo
read -r -p "Type 'yes' to continue: " confirm
if [[ "$confirm" != "yes" ]]; then
  echo "Aborted."
  exit 1
fi

DATABASE_URL="$PROD_DB_URL" npx drizzle-kit migrate

echo
echo "Done. Verify in Neon console or with: DATABASE_URL='...' npm run db:studio"
