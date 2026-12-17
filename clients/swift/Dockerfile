FROM swift:6.4.4-noble AS build
WORKDIR /src
COPY client.swift ./
RUN swiftc -O client.swift -o client && strip client \
 && swift --version 2>&1 | head -1 > /toolchain.txt

# The slim image is the Swift runtime with no compiler: the binary links
# Foundation, FoundationNetworking and libcurl from it.
FROM swift:6.4.4-noble-slim
COPY --from=build /src/client /app/client
COPY --from=build /toolchain.txt /toolchain.txt
ENTRYPOINT ["/app/client"]
