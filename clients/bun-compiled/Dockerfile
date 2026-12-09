FROM oven/bun:1.4.5-slim AS build
COPY client.ts /src/client.ts
RUN bun build --compile --minify /src/client.ts --outfile /client && echo "bun $(bun --version), build --compile" > /toolchain.txt

FROM debian:trixie-slim
COPY --from=build /client /app/client
COPY --from=build /toolchain.txt /toolchain.txt
ENTRYPOINT ["/app/client"]
