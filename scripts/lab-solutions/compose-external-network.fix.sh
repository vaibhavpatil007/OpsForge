# Reference solution for compose-external-network – applied by npm run lab:test
docker network create platform-net
cat > /root/lab/platform/compose.yaml <<'Y'
name: platform
services:
  cache:
    image: redis:7-alpine
    networks: [default, platform-net]
networks:
  platform-net:
    external: true
Y
cat > /root/lab/shop/compose.yaml <<'Y'
name: shop
services:
  api:
    image: redis:7-alpine
    command: ["sleep", "infinity"]
    networks: [default, platform-net]
networks:
  platform-net:
    external: true
Y
cd /root/lab/platform && docker compose up -d 2>&1 | tail -2
cd /root/lab/shop && docker compose up -d 2>&1 | tail -2
