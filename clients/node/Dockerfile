FROM node:26-slim
RUN echo "node $(node --version)" > /toolchain.txt
COPY client.ts /app/client.ts
ENTRYPOINT ["node", "/app/client.ts"]
