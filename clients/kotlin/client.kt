// A Claude Messages API client in one Kotlin file: the JDK's java.net.http
// client, and a JSON reader and writer written here, because neither Kotlin's
// standard library nor the JDK has one. Streams the reply, completes one tool
// call, reports API errors.
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpRequest.BodyPublishers
import java.net.http.HttpResponse.BodyHandlers
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import kotlin.system.exitProcess

const val VERSION = "2023-06-01"
val tools = listOf(mapOf(
    "name" to "local_time",
    "description" to "The current local time in an IANA timezone.",
    "input_schema" to mapOf(
        "type" to "object",
        "properties" to mapOf("timezone" to mapOf("type" to "string", "description" to "IANA timezone, e.g. Europe/London")),
        "required" to listOf("timezone"),
    ),
))

fun fail(message: String, code: Int = 1): Nothing {
    System.err.println(message)
    exitProcess(code)
}

fun localTime(timezone: String): String = try {
    ZonedDateTime.now(ZoneId.of(timezone)).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
} catch (e: java.time.DateTimeException) {
    "unknown timezone $timezone"
}

// JSON out: maps, lists, strings, and anything else by its toString.
fun json(v: Any?): String = when (v) {
    is String -> buildString {
        append('"')
        for (c in v) when {
            c == '"' || c == '\\' -> append('\\').append(c)
            c < ' ' -> append("\\u%04x".format(c.code))
            else -> append(c)
        }
        append('"')
    }
    is Map<*, *> -> v.entries.joinToString(",", "{", "}") { json(it.key.toString()) + ":" + json(it.value) }
    is List<*> -> v.joinToString(",", "[", "]") { json(it) }
    else -> v.toString()
}

// JSON in: one recursive function over the text, returning maps, lists,
// strings, doubles, booleans and null.
class Json(private val s: String) {
    private var i = 0

    fun value(): Any? {
        space()
        return when (s[i]) {
            '{' -> buildMap {
                i++; space()
                if (s[i] == '}') i++ else do { space(); val k = string(); space(); i++; put(k, value()); space() } while (s[i++] == ',')
            }
            '[' -> buildList {
                i++; space()
                if (s[i] == ']') i++ else do { add(value()); space() } while (s[i++] == ',')
            }
            '"' -> string()
            't' -> true.also { i += 4 }
            'f' -> false.also { i += 5 }
            'n' -> null.also { i += 4 }
            else -> { val start = i; while (i < s.length && s[i] in "+-.eE0123456789") i++; s.substring(start, i).toDouble() }
        }
    }

    private fun space() { while (i < s.length && s[i].isWhitespace()) i++ }

    private fun string(): String = buildString {
        i++
        while (s[i] != '"') {
            if (s[i] == '\\') when (val e = s[++i]) {
                'n' -> append('\n'); 't' -> append('\t'); 'r' -> append('\r'); 'b' -> append('\b'); 'f' -> append('\u000C')
                'u' -> { append(s.substring(i + 1, i + 5).toInt(16).toChar()); i += 4 } // a surrogate pair arrives as two of these
                else -> append(e)
            } else append(s[i])
            i++
        }
        i++
    }
}

@Suppress("UNCHECKED_CAST")
fun obj(v: Any?) = v as? Map<String, Any?> ?: emptyMap()

fun main() {
    val key = System.getenv("ANTHROPIC_API_KEY")?.ifEmpty { null } ?: fail("ANTHROPIC_API_KEY is not set", 2)
    val base = System.getenv("ANTHROPIC_BASE_URL") ?: "https://api.anthropic.com"
    val model = System.getenv("MODEL") ?: "claude-opus-5-5"
    val prompt = System.`in`.readBytes().decodeToString()

    val http = HttpClient.newHttpClient() // one client, so one connection
    val messages = mutableListOf<Map<String, Any?>>(mapOf("role" to "user", "content" to prompt))

    while (true) {
        val body = json(mapOf("model" to model, "max_tokens" to 1024, "stream" to true, "tools" to tools, "messages" to messages))
        val request = HttpRequest.newBuilder(URI("$base/v1/messages"))
            .header("x-api-key", key).header("anthropic-version", VERSION).header("content-type", "application/json")
            .POST(BodyPublishers.ofString(body)).build()
        val response = http.send(request, BodyHandlers.ofLines()) // returns at the headers; the lines arrive as they are sent
        if (response.statusCode() / 100 != 2) {
            val text = response.body().toList().joinToString("\n")
            val message = runCatching { obj(obj(Json(text).value())["error"])["message"] as? String }.getOrNull()
            fail("error ${response.statusCode()}: ${message ?: text}")
        }

        val content = mutableListOf<MutableMap<String, Any?>>()
        val partial = mutableListOf<StringBuilder>()
        var stop: String? = null
        for (line in response.body()) {
            if (!line.startsWith("data: ")) continue // event:, ping bodies, blank separators
            val ev = obj(Json(line.substring(6)).value())
            val index = (ev["index"] as? Double)?.toInt() ?: 0
            val delta = obj(ev["delta"])
            when (ev["type"]) {
                "content_block_start" -> { content += obj(ev["content_block"]).toMutableMap(); partial += StringBuilder() }
                "content_block_delta" -> {
                    (delta["text"] as? String)?.let {
                        print(it)
                        System.out.flush()
                        content[index]["text"] = (content[index]["text"] as? String ?: "") + it
                    }
                    (delta["partial_json"] as? String)?.let { partial[index].append(it) }
                }
                "content_block_stop" ->
                    if (content[index]["type"] == "tool_use" && partial[index].isNotEmpty()) content[index]["input"] = Json(partial[index].toString()).value()
                "message_delta" -> stop = delta["stop_reason"] as? String
            }
        }
        println()
        if (stop != "tool_use") {
            http.close() // stops the client's selector thread, which otherwise holds the JVM's exit up for 300 ms
            return
        }

        val results = content.filter { it["type"] == "tool_use" }.map {
            val result = if (it["name"] == "local_time") localTime(obj(it["input"])["timezone"] as? String ?: "UTC") else "unknown tool ${it["name"]}"
            mapOf("type" to "tool_result", "tool_use_id" to it["id"], "content" to result)
        }
        messages += mapOf("role" to "assistant", "content" to content)
        messages += mapOf("role" to "user", "content" to results)
    }
}
