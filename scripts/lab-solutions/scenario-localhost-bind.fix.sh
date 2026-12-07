# Reference solution for scenario-localhost-bind – applied by npm run lab:test
docker rm -f ledger && docker run -d --name ledger -p 8090:8090 -e BIND_ADDR=0.0.0.0 ledger:1.0 && sleep 2
