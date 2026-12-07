# Shows the broken state of scenario-k8s-job-secret before the fix (output only, not graded)
sleep 15; kubectl -n release get pods; kubectl -n release describe pod -l job-name=migrate | grep -A2 -i 'warning\|error' | head -5
