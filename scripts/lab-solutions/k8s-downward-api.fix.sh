# Reference solution for k8s-downward-api – applied by npm run lab:test
cat > /root/lab/reporter.yaml <<'Y'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: reporter
  namespace: obs
spec:
  replicas: 1
  selector:
    matchLabels: { app: reporter }
  template:
    metadata:
      labels: { app: reporter, tier: observability }
    spec:
      containers:
        - name: reporter
          image: busybox:1.37
          command: ["sh", "-c", "sleep 1000000"]
          resources:
            requests: { cpu: 50m, memory: 32Mi }
            limits: { cpu: 250m, memory: 64Mi }
          env:
            - name: POD_NAME
              valueFrom: { fieldRef: { fieldPath: metadata.name } }
            - name: POD_NAMESPACE
              valueFrom: { fieldRef: { fieldPath: metadata.namespace } }
            - name: NODE_NAME
              valueFrom: { fieldRef: { fieldPath: spec.nodeName } }
            - name: MEM_LIMIT_MI
              valueFrom: { resourceFieldRef: { containerName: reporter, resource: limits.memory, divisor: 1Mi } }
            - name: CPU_LIMIT
              valueFrom: { resourceFieldRef: { containerName: reporter, resource: limits.cpu } }
          volumeMounts:
            - { name: podinfo, mountPath: /etc/podinfo }
      volumes:
        - name: podinfo
          downwardAPI:
            items:
              - { path: labels, fieldRef: { fieldPath: metadata.labels } }
Y
kubectl apply -f /root/lab/reporter.yaml && kubectl -n obs rollout status deploy/reporter --timeout=120s
kubectl -n obs exec deploy/reporter -- sh -c 'echo $POD_NAME $POD_NAMESPACE $NODE_NAME mem=$MEM_LIMIT_MI cpu=$CPU_LIMIT; cat /etc/podinfo/labels'
