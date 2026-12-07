# Reference solution for scenario-k8s-quota-blocked – applied by npm run lab:test
kubectl -n team-a set resources deploy/catalog --requests=cpu=100m,memory=128Mi --limits=cpu=200m,memory=256Mi
kubectl -n team-a rollout status deploy/catalog --timeout=180s; kubectl -n team-a describe quota | tail -8
