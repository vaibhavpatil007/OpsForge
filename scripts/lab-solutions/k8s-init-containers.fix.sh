# Reference solution for k8s-init-containers – applied by npm run lab:test
cat > /root/lab/web.yaml <<'Y'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: shop
spec:
  replicas: 2
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      initContainers:
        - name: wait-for-db
          image: busybox:1.37
          command: ["sh", "-c", "until echo PING | nc -w 2 db 6379 | grep -q PONG; do echo waiting for db; sleep 2; done"]
        - name: render
          image: busybox:1.37
          command: ["sh", "-c", "echo \"<h1>shop ready on $(hostname)</h1>\" > /work/index.html"]
          volumeMounts:
            - { name: html, mountPath: /work }
      containers:
        - name: web
          image: nginx:1.27-alpine
          volumeMounts:
            - { name: html, mountPath: /usr/share/nginx/html }
      volumes:
        - { name: html, emptyDir: {} }
Y
kubectl apply -f /root/lab/web.yaml; sleep 20; kubectl -n shop get pods
kubectl -n shop logs deploy/web -c wait-for-db | tail -2
kubectl -n shop scale deploy db --replicas=1
kubectl -n shop rollout status deploy/web --timeout=180s; kubectl -n shop get pods
