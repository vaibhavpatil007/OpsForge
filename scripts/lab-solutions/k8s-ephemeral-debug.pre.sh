# Shows the broken state of k8s-ephemeral-debug before the fix (output only, not graded)
sleep 10; kubectl -n vault get pods; kubectl -n vault logs worker | tail -2
