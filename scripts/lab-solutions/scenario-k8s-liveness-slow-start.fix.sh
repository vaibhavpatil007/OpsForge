# Reference solution for scenario-k8s-liveness-slow-start – applied by npm run lab:test
kubectl -n ledger patch deploy ledger --type=json -p='[{"op":"add","path":"/spec/template/spec/containers/0/startupProbe","value":{"httpGet":{"path":"/","port":80},"periodSeconds":5,"failureThreshold":12}}]'
kubectl -n ledger rollout status deploy/ledger --timeout=240s; kubectl -n ledger get pods
