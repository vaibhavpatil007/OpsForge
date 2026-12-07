# Reference solution for scenario-k8s-job-secret – applied by npm run lab:test
sed -i 's/name: db-creds/name: db-credentials/' /root/lab/migrate.yaml
kubectl apply -f /root/lab/migrate.yaml 2>&1 | tail -1
kubectl replace --force -f /root/lab/migrate.yaml
kubectl -n release wait --for=condition=complete job/migrate --timeout=120s; kubectl -n release logs job/migrate
