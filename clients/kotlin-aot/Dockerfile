FROM eclipse-temurin:25.0.5.1_2-jdk-noble AS build
ADD --checksum=sha256:eed3e0c994d7588d27f74e80c5623a97118006d78ed2c5bb756af97903815a27 \
    https://github.com/JetBrains/kotlin/releases/download/v2.5.0/kotlin-compiler-2.5.0.zip /kotlinc.zip
RUN cd /opt && jar xf /kotlinc.zip && chmod +x /opt/kotlinc/bin/*
WORKDIR /src
COPY client.kt ./
RUN /opt/kotlinc/bin/kotlinc client.kt -include-runtime -d client.jar \
 && echo "kotlinc-jvm $(cat /opt/kotlinc/build.txt | cut -d- -f1);$(java -XX:UseSVE=0 -version 2>&1 | sed -n 2p);AOT cache" > /toolchain.txt
# The AOT cache is recorded from a training run, and a training run needs
# something to talk to. This is a stand-in for the API with the JDK's own
# HTTP server: a tool call for the first request and text for the second.
COPY <<'JAVA' /src/Train.java
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;

public class Train {
    static String sse(String... events) {
        var sb = new StringBuilder();
        for (var e : events) sb.append("event: x\ndata: ").append(e).append("\n\n");
        return sb.toString();
    }
    public static void main(String[] a) throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 8080), 0);
        server.createContext("/v1/messages", x -> {
            var second = new String(x.getRequestBody().readAllBytes()).contains("tool_result");
            var body = second
                ? sse("{\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}",
                      "{\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"It is caf\\u00e9 time \\ud83d\\udc4d.\"}}",
                      "{\"type\":\"content_block_stop\",\"index\":0}",
                      "{\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"}}")
                : sse("{\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"tool_use\",\"id\":\"toolu_1\",\"name\":\"local_time\",\"input\":{}}}",
                      "{\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\\\"timezone\\\": \\\"Europe\"}}",
                      "{\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"/London\\\"}\"}}",
                      "{\"type\":\"content_block_stop\",\"index\":0}",
                      "{\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"tool_use\"}}");
            x.getResponseHeaders().add("content-type", "text/event-stream");
            x.sendResponseHeaders(200, 0);
            try (var out = x.getResponseBody()) { out.write(body.getBytes()); }
        });
        server.start();
    }
}
JAVA
RUN javac -d /src/train Train.java

# The cache is tied to the JVM that wrote it, so the training run happens on
# the runtime image, with the jar at the path it will have when it runs.
FROM eclipse-temurin:25.0.5.1_2-jre-noble AS train
COPY --from=build /src/client.jar /app/client.jar
COPY --from=build /src/train /train
RUN (java -XX:UseSVE=0 -cp /train Train &) && sleep 2 \
 && echo "What time is it in London right now?" | ANTHROPIC_API_KEY=train ANTHROPIC_BASE_URL=http://127.0.0.1:8080 \
    java -XX:UseSVE=0 -XX:AOTCacheOutput=/app/client.aot -jar /app/client.jar && ls -la /app

FROM eclipse-temurin:25.0.5.1_2-jre-noble
COPY --from=train /app/client.jar /app/client.jar
COPY --from=train /app/client.aot /app/client.aot
COPY --from=build /toolchain.txt /toolchain.txt
ENTRYPOINT ["java", "-XX:AOTCache=/app/client.aot", "-jar", "/app/client.jar"]
