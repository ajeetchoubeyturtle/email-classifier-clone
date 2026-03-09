#!/bin/sh
set -e

echo "Running database migrations..."
node server/src/database/migrate.js

echo "Running database seeds..."
node server/src/database/seed.js

echo "Starting LibreDesk server..."
exec node server/src/index.js
