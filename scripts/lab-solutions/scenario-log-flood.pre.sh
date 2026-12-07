# Shows the broken state of scenario-log-flood before the fix (output only, not graded)
du -sh /var/lib/docker/containers/$(docker inspect -f '{{.Id}}' telemetry); docker inspect -f '{{json .HostConfig.LogConfig}}' telemetry
