# Shows the broken state of scenario-localhost-bind before the fix (output only, not graded)
sleep 2; docker logs ledger; curl -s --max-time 3 localhost:8090; echo "curl exit $?"
