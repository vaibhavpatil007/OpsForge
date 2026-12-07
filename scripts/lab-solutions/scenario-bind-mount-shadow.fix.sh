# Reference solution for scenario-bind-mount-shadow – applied by npm run lab:test
docker rm -f notes && docker run -d --name notes --restart unless-stopped -p 8095:8095 -v /root/lab/notes/data:/app/data notes:2.1 && sleep 2
