# Shows the broken state of format-filter-queries before the fix (output only, not graded)
docker ps -a --format '{{.Names}} {{.Status}} {{.Labels}}'
