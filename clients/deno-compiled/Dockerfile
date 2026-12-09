FROM denoland/deno:debian-2.9.8 AS build
COPY client.ts /src/client.ts
RUN deno compile --allow-env --allow-net --output /client /src/client.ts && echo "$(deno --version | head -1 | cut -d' ' -f1,2), compile" > /toolchain.txt

FROM debian:trixie-slim
COPY --from=build /client /app/client
COPY --from=build /toolchain.txt /toolchain.txt
ENTRYPOINT ["/app/client"]
