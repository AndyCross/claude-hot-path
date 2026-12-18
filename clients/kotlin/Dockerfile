FROM eclipse-temurin:25.0.5.1_2-jdk-noble AS build
ADD --checksum=sha256:eed3e0c994d7588d27f74e80c5623a97118006d78ed2c5bb756af97903815a27 \
    https://github.com/JetBrains/kotlin/releases/download/v2.5.0/kotlin-compiler-2.5.0.zip /kotlinc.zip
# The JDK's own jar tool unpacks the zip, so nothing is installed for it.
RUN cd /opt && jar xf /kotlinc.zip && chmod +x /opt/kotlinc/bin/*
WORKDIR /src
COPY client.kt ./
# -include-runtime puts Kotlin's standard library in the jar beside the client.
RUN /opt/kotlinc/bin/kotlinc client.kt -include-runtime -d client.jar \
 && echo "kotlinc-jvm $(cat /opt/kotlinc/build.txt | cut -d- -f1);$(java -XX:UseSVE=0 -version 2>&1 | sed -n 2p)" > /toolchain.txt

FROM eclipse-temurin:25.0.5.1_2-jre-noble
COPY --from=build /src/client.jar /app/client.jar
COPY --from=build /toolchain.txt /toolchain.txt
ENTRYPOINT ["java", "-jar", "/app/client.jar"]
