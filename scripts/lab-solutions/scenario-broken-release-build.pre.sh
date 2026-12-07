# Shows the broken state of scenario-broken-release-build before the fix (output only, not graded)
cd /root/lab/site
docker build -q -t t1 . 2>&1 | tail -2; echo "--- fix 1"; sed 's/--from=builder/--from=build/' Dockerfile > D1
docker build -q -f D1 -t t1 . 2>&1 | tail -2; echo "--- fix 2"; cp .dockerignore .di.bak; echo '!VERSION' >> .dockerignore
docker build -q -f D1 -t t1 . 2>&1 | tail -2; cp .di.bak .dockerignore; rm -f D1 .di.bak; docker rmi t1 >/dev/null 2>&1; true
