#!/bin/sh
# Container start-up:
#  - JWT_SECRET: use the one given; otherwise create a random one once and keep it
#    in the data volume, so logins survive restarts. No secret is baked into the image.
#  - Database: on first start (no database file yet) load the demo data.
set -e

if [ -z "$JWT_SECRET" ]; then
  SECRET_FILE=/data/.jwt_secret
  if [ ! -s "$SECRET_FILE" ]; then
    node -e "process.stdout.write(require('crypto').randomBytes(48).toString('hex'))" > "$SECRET_FILE"
    chmod 600 "$SECRET_FILE"
  fi
  JWT_SECRET=$(cat "$SECRET_FILE")
  export JWT_SECRET
fi

if [ ! -f "$DB_PATH" ] && [ "${SEED_ON_FIRST_START:-true}" = "true" ]; then
  echo "No database at $DB_PATH - loading demo data."
  node --disable-warning=ExperimentalWarning scripts/seed.js
fi

exec "$@"
