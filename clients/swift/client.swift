// A Claude Messages API client in one Swift file: Foundation's URLSession and
// JSONSerialization, nothing installed. Streams the reply, completes one tool
// call, reports API errors. The same file builds on macOS and on Linux.
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking // URLSession lives here on Linux
#endif

let version = "2023-06-01"
let tools: [[String: Any]] = [[
    "name": "local_time",
    "description": "The current local time in an IANA timezone.",
    "input_schema": [
        "type": "object",
        "properties": ["timezone": ["type": "string", "description": "IANA timezone, e.g. Europe/London"]],
        "required": ["timezone"],
    ],
]]

func fail(_ message: String, code: Int32 = 1) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(code)
}

func localTime(_ timezone: String) -> String {
    guard let zone = TimeZone(identifier: timezone) else { return "unknown timezone \(timezone)" }
    let formatter = ISO8601DateFormatter()
    formatter.timeZone = zone
    return formatter.string(from: Date())
}

// URLSession hands the body to a delegate in chunks, on its own queue. This
// object cuts the chunks into lines, reads the six event types, and signals
// the main thread when the response is over.
final class Stream: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    var content: [[String: Any]] = []
    var partial: [String] = []
    var stop: String?
    var status = 0
    var buffer = Data()
    var error: Error?
    let done = DispatchSemaphore(value: 0)

    func send(_ request: URLRequest, on session: URLSession) {
        (content, partial, stop, status, buffer, error) = ([], [], nil, 0, Data(), nil)
        session.dataTask(with: request).resume()
        done.wait()
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        status = (response as? HTTPURLResponse)?.statusCode ?? 0
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        buffer.append(data)
        guard status / 100 == 2 else { return } // an error body is read whole, afterwards
        while let newline = buffer.firstIndex(of: 0x0A) {
            let line = Data(buffer[..<newline])
            buffer = Data(buffer[(newline + 1)...])
            if line.starts(with: Data("data: ".utf8)) { handle(line.dropFirst(6)) } // not event:, ping, blanks
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        self.error = error
        done.signal()
    }

    func handle(_ json: Data) {
        guard let ev = try? JSONSerialization.jsonObject(with: json) as? [String: Any] else { return }
        let index = ev["index"] as? Int ?? 0
        let delta = ev["delta"] as? [String: Any] ?? [:]
        switch ev["type"] as? String {
        case "content_block_start":
            content.append(ev["content_block"] as? [String: Any] ?? [:])
            partial.append("")
        case "content_block_delta":
            if let text = delta["text"] as? String {
                FileHandle.standardOutput.write(Data(text.utf8)) // unbuffered, so it shows now
                content[index]["text"] = (content[index]["text"] as? String ?? "") + text
            } else if let fragment = delta["partial_json"] as? String {
                partial[index] += fragment
            }
        case "content_block_stop":
            if content[index]["type"] as? String == "tool_use", !partial[index].isEmpty {
                content[index]["input"] = try? JSONSerialization.jsonObject(with: Data(partial[index].utf8))
            }
        case "message_delta":
            stop = delta["stop_reason"] as? String
        default:
            break
        }
    }
}

let env = ProcessInfo.processInfo.environment
guard let key = env["ANTHROPIC_API_KEY"], !key.isEmpty else { fail("ANTHROPIC_API_KEY is not set", code: 2) }
let base = env["ANTHROPIC_BASE_URL"] ?? "https://api.anthropic.com"
let model = env["MODEL"] ?? "claude-opus-5-5"
let prompt = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)

let stream = Stream()
let session = URLSession(configuration: .ephemeral, delegate: stream, delegateQueue: nil) // one session, so one connection
var messages: [[String: Any]] = [["role": "user", "content": prompt]]

while true {
    var request = URLRequest(url: URL(string: base + "/v1/messages")!)
    request.httpMethod = "POST"
    request.setValue(key, forHTTPHeaderField: "x-api-key")
    request.setValue(version, forHTTPHeaderField: "anthropic-version")
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.httpBody = try! JSONSerialization.data(withJSONObject: [
        "model": model, "max_tokens": 1024, "stream": true, "tools": tools, "messages": messages,
    ] as [String: Any])
    stream.send(request, on: session)

    if let error = stream.error { fail("error: \(error.localizedDescription)") }
    if stream.status / 100 != 2 {
        let body = try? JSONSerialization.jsonObject(with: stream.buffer) as? [String: Any]
        let message = (body?["error"] as? [String: Any])?["message"] as? String
        fail("error \(stream.status): \(message ?? String(decoding: stream.buffer, as: UTF8.self))")
    }
    FileHandle.standardOutput.write(Data("\n".utf8))
    guard stream.stop == "tool_use" else { exit(0) }

    var results: [[String: Any]] = []
    for block in stream.content where block["type"] as? String == "tool_use" {
        let timezone = (block["input"] as? [String: Any])?["timezone"] as? String ?? "UTC"
        let result = block["name"] as? String == "local_time" ? localTime(timezone) : "unknown tool \(block["name"] ?? "")"
        results.append(["type": "tool_result", "tool_use_id": block["id"] ?? "", "content": result])
    }
    messages.append(["role": "assistant", "content": stream.content])
    messages.append(["role": "user", "content": results])
}
