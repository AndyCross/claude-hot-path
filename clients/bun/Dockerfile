FROM oven/bun:1.4.5-slim
RUN echo "bun $(bun --version)" > /toolchain.txt
COPY client.ts /app/client.ts
ENTRYPOINT ["bun", "/app/client.ts"]
