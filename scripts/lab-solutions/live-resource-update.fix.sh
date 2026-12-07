# Reference solution for live-resource-update – applied by npm run lab:test
docker update --memory 256m --memory-swap 512m --cpus 1.5 --pids-limit 200 --restart unless-stopped worker
