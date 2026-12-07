# Shows the broken state of scenario-bind-mount-shadow before the fix (output only, not graded)
sleep 4; docker ps -a --format '{{.Names}} {{.Status}}'; docker logs notes 2>&1 | tail -3
