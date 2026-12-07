# Shows the broken state of live-resource-update before the fix (output only, not graded)
docker update --memory 256m worker; echo "update-alone exit $?"
