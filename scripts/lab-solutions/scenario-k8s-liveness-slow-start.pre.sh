# Shows the broken state of scenario-k8s-liveness-slow-start before the fix (output only, not graded)
sleep 45; kubectl -n ledger get pods; kubectl -n ledger get events --field-selector reason=Unhealthy | tail -2
