# Reference solution for scenario-broken-release-build – applied by npm run lab:test
cd /root/lab/site
sed -i 's/--from=builder/--from=build/; s#/src/public#/src/dist#' Dockerfile
echo '!VERSION' >> .dockerignore
docker build -q -t site:2.4 .
docker rm -f site && docker run -d --name site -p 8097:80 site:2.4 && sleep 2
