# Reference solution for k8s-ephemeral-debug – applied by npm run lab:test
kubectl -n vault debug api --image=busybox:1.37 --target=api -c dbg -- cat /proc/1/root/tmp/token
for i in $(seq 1 30); do kubectl -n vault logs api -c dbg 2>/dev/null | grep -q . && break; sleep 2; done
kubectl -n vault logs api -c dbg > /root/lab/token.txt; echo "token: $(cat /root/lab/token.txt)"
kubectl -n vault debug worker --copy-to=worker-debug --container=worker -- sleep 1d
kubectl -n vault wait --for=condition=Ready pod/worker-debug --timeout=120s; kubectl -n vault get pods
