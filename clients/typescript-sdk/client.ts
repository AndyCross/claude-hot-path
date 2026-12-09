// The baseline: the official TypeScript SDK, used the way its docs say to.
//
// Same spec as every hand-written client on the board. The SDK reads
// ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL from the environment itself, streams
// with messages.stream(), and the tool loop is the manual one from its docs.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = process.env.MODEL ?? "claude-opus-5-5";
const TOOLS: Anthropic.Tool[] = [{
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

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY is not set");
  process.exit(2);
}
// SDK 1.x sends the key as "Authorization: Bearer" with API version 2026-10-21.
// The spec, and the mock that checks it, were pinned to x-api-key before that
// release, so the header is added here. Nothing else about the SDK is changed.
const client = new Anthropic({ maxRetries: 0, defaultHeaders: { "x-api-key": process.env.ANTHROPIC_API_KEY } });

let prompt = "";
for await (const chunk of process.stdin.setEncoding("utf8")) prompt += chunk;

const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
while (true) {
  let response: Anthropic.Message;
  try {
    const stream = client.messages.stream({ model: MODEL, max_tokens: 1024, tools: TOOLS, messages })
      .on("text", (text) => process.stdout.write(text));
    response = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.APIError) {
      const body = e.error as { error?: { message?: string } } | undefined;
      console.error(`error ${e.status}: ${body?.error?.message ?? e.message}`);
      process.exit(1);
    }
    throw e;
  }
  process.stdout.write("\n");
  if (response.stop_reason !== "tool_use") break;
  const results: Anthropic.ToolResultBlockParam[] = [];
  for (const block of response.content) {
    if (block.type === "tool_use") {
      const input = block.input as { timezone?: string };
      results.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: block.name === "local_time" ? localTime(input.timezone ?? "UTC") : `unknown tool ${block.name}`,
      });
    }
  }
  messages.push({ role: "assistant", content: response.content }, { role: "user", content: results });
}
