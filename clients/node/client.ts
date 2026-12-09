// A Claude Messages API client in one TypeScript file: fetch, a ReadableStream
// and JSON, nothing installed. The same file runs unchanged on Node, Bun and
// Deno. Streams the reply, completes one tool call, reports API errors.

type Block = { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> };
type Message = { role: "user" | "assistant"; content: string | object[] };

const VERSION = "2023-06-01";
const TOOLS = [{
  name: "local_time",
  description: "The current local time in an IANA timezone.",
  input_schema: {
    type: "object",
    properties: { timezone: { type: "string", description: "IANA timezone, e.g. Europe/London" } },
    required: ["timezone"],
  },
}];

function localTime(timezone: string): string {
  try {
    return Temporal.Now.zonedDateTimeISO(timezone).toString({ smallestUnit: "second", timeZoneName: "never" });
  } catch {
    return `unknown timezone ${timezone}`;
  }
}

// POST once, print text deltas as they arrive, return the content and stop reason.
async function stream(base: string, key: string, body: object): Promise<{ content: Block[]; stop: string | null }> {
  const resp = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": VERSION, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const raw = await resp.text();
    let message = raw.trim();
    try { message = JSON.parse(raw).error.message; } catch { /* not JSON: print the body */ }
    console.error(`error ${resp.status}: ${message}`);
    process.exit(1);
  }

  const content: Block[] = [];
  const partial: string[] = [];
  let stop: string | null = null;
  let buffer = "";
  // A chunk is whatever bytes arrived, so it can end mid-line. Keep the
  // unfinished tail in the buffer and handle only the complete lines.
  for await (const chunk of resp.body!.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let end: number;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!line.startsWith("data: ")) continue; // event:, ping, blank separators
      const ev = JSON.parse(line.slice(6));
      const index: number = ev.index ?? 0;
      if (ev.type === "content_block_start") {
        content[index] = ev.content_block;
        partial[index] = "";
      } else if (ev.type === "content_block_delta") {
        if (ev.delta.type === "text_delta") {
          process.stdout.write(ev.delta.text);
          content[index].text = (content[index].text ?? "") + ev.delta.text;
        } else if (ev.delta.type === "input_json_delta") {
          partial[index] += ev.delta.partial_json;
        }
      } else if (ev.type === "content_block_stop") {
        if (content[index].type === "tool_use" && partial[index]) content[index].input = JSON.parse(partial[index]);
      } else if (ev.type === "message_delta") {
        stop = ev.delta.stop_reason ?? null;
      }
    }
  }
  return { content, stop };
}

const key = process.env.ANTHROPIC_API_KEY;
if (!key) {
  console.error("ANTHROPIC_API_KEY is not set");
  process.exit(2);
}
const base = (process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com").replace(/\/$/, "");
const model = process.env.MODEL ?? "claude-opus-5-5";

let prompt = "";
for await (const chunk of process.stdin.setEncoding("utf8")) prompt += chunk;

const messages: Message[] = [{ role: "user", content: prompt }];
while (true) {
  const { content, stop } = await stream(base, key, { model, max_tokens: 1024, stream: true, tools: TOOLS, messages });
  process.stdout.write("\n");
  if (stop !== "tool_use") break;
  const results = content.filter((b) => b.type === "tool_use").map((b) => ({
    type: "tool_result",
    tool_use_id: b.id,
    content: b.name === "local_time" ? localTime(String(b.input?.timezone ?? "UTC")) : `unknown tool ${b.name}`,
  }));
  messages.push({ role: "assistant", content }, { role: "user", content: results });
}
