# Reference solution for scenario-log-flood – applied by npm run lab:test
cmd=$(docker inspect -f '{{index .Config.Cmd 2}}' telemetry)
docker rm -f telemetry
docker run -d --name telemetry --log-opt max-size=10m --log-opt max-file=3 alpine:3.20 sh -c "$cmd"
sleep 20; du -sh /var/lib/docker/containers/$(docker inspect -f '{{.Id}}' telemetry); ls -la /var/lib/docker/containers/$(docker inspect -f '{{.Id}}' telemetry)
