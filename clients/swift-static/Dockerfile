FROM swift:6.4.4-noble AS build
WORKDIR /src
COPY client.swift ./
RUN swiftc -O -static-stdlib client.swift -o client && strip client \
 && echo "$(swift --version 2>&1 | head -1);-static-stdlib" > /toolchain.txt

# Foundation is inside the binary now, so a plain Ubuntu will do. libcurl is
# still a shared library: FoundationNetworking links the system's.
FROM ubuntu:noble
RUN apt-get update && apt-get install -y --no-install-recommends libcurl4t64 ca-certificates tzdata && rm -rf /var/lib/apt/lists/*
COPY --from=build /src/client /app/client
COPY --from=build /toolchain.txt /toolchain.txt
ENTRYPOINT ["/app/client"]
