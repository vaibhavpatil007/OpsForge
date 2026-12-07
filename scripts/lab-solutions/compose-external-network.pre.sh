# Shows the broken state of compose-external-network before the fix (output only, not graded)
docker compose -p shop exec -T api redis-cli -h cache ping; echo "exit $?"
