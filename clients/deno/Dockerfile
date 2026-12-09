FROM denoland/deno:debian-2.9.8
RUN deno --version | head -1 | cut -d' ' -f1,2 > /toolchain.txt
COPY client.ts /app/client.ts
ENTRYPOINT ["deno", "run", "--allow-env", "--allow-net", "/app/client.ts"]
