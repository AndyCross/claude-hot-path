FROM swift:6.4.4-noble AS build
RUN swift sdk install https://download.swift.org/swift-6.4.4-release/static-sdk/swift-6.4.4-RELEASE/swift-6.4.4-RELEASE_static-linux-0.1.0.artifactbundle.tar.gz \
      --checksum 3360d7f1266fa76c74dd5ab91faab000486d536b3fcebea7166e36580c398e2c
# The Static Linux SDK is used through the package manager, so the one source
# file gets a two-line manifest around it for the build.
WORKDIR /src
RUN mkdir -p Sources/client && printf '// swift-tools-version:6.0\nimport PackageDescription\nlet package = Package(name: "client", targets: [.executableTarget(name: "client", swiftSettings: [.swiftLanguageMode(.v5)])])\n' > Package.swift
COPY client.swift Sources/client/main.swift
RUN swift build -c release --swift-sdk "$(uname -m)-swift-linux-musl" \
 && cp "$(swift build -c release --swift-sdk "$(uname -m)-swift-linux-musl" --show-bin-path)/client" /client \
 && (llvm-strip /client || strip /client) \
 && echo "$(swift --version 2>&1 | head -1);Static Linux SDK 0.1.0, musl" > /toolchain.txt

FROM scratch
COPY --from=build /client /app/client
COPY --from=build /toolchain.txt /toolchain.txt
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /usr/share/zoneinfo /usr/share/zoneinfo
ENTRYPOINT ["/app/client"]
