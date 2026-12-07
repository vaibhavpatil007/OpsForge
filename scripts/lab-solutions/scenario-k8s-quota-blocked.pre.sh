# Shows the broken state of scenario-k8s-quota-blocked before the fix (output only, not graded)
sleep 5; kubectl -n team-a get deploy,pods; kubectl -n team-a describe rs -l app=catalog | grep -i failedcreate | head -2
