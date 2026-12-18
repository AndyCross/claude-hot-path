FROM eclipse-temurin:25.0.5.1_2-jdk-noble AS build
ADD --checksum=sha256:eed3e0c994d7588d27f74e80c5623a97118006d78ed2c5bb756af97903815a27 \
    https://github.com/JetBrains/kotlin/releases/download/v2.5.0/kotlin-compiler-2.5.0.zip /kotlinc.zip
RUN cd /opt && jar xf /kotlinc.zip && chmod +x /opt/kotlinc/bin/*
WORKDIR /src
COPY client.kt ./
RUN /opt/kotlinc/bin/kotlinc client.kt -include-runtime -d client.jar

# GraalVM's native-image compiles the same jar ahead of time into one
# executable. Everything is linked in but the C library: the fully static
# musl build is offered for x86-64 only, and the bench also runs on arm64.
FROM ghcr.io/graalvm/native-image-community:25i6-25.0.5.1 AS native
COPY --from=build /src/client.jar /src/client.jar
RUN native-image --static-nolibc -jar /src/client.jar -o /client \
 && echo "kotlinc-jvm 2.5.0;$(native-image --version | head -1);--static-nolibc" > /toolchain.txt

FROM debian:trixie-slim
COPY --from=native /client /app/client
COPY --from=native /toolchain.txt /toolchain.txt
ENTRYPOINT ["/app/client"]
