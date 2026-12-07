#!/bin/sh
# Starts the OpsForge API container: apply database migrations, load the
# curriculum (idempotent; SEED_ON_START=false skips it), then run the API.
set -e
cd /app
npx prisma migrate deploy --schema packages/db/prisma/schema.prisma
if [ "${SEED_ON_START:-true}" = "true" ]; then
  npx tsx packages/db/prisma/seed.ts
fi
cd apps/api
exec npx tsx src/index.ts
