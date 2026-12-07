# Reference solution for format-filter-queries – applied by npm run lab:test
docker ps --filter label=team=payments --format '{{.Names}} {{.Image}}' | sort > /root/lab/payments.txt
docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' pay-api > /root/lab/pay-api-ip.txt
docker container prune -f --filter label=env=ci; cat /root/lab/payments.txt /root/lab/pay-api-ip.txt
