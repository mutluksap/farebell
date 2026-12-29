import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createMcpSession, type McpSession } from "./mcp-session.ts";
import { ProviderAnswerError, ProviderBusyError } from "./provider.ts";

type Answer = { status: number } | { text: string } | "silence";

let server: Server;
let url: string;
let session: McpSession;
let answers: Answer[]; // for the coming tool calls
let toolCalls: string[]; // the session of each tool call
let ended: string[];

beforeEach(async () => {
  [answers, toolCalls, ended] = [[], [], []];
  let sessions = 0;
  // Just enough of an MCP server for the real client.
  server = createServer(async (request, response) => {
    const id = request.headers["mcp-session-id"] as string;
    if (request.method === "DELETE") ended.push(id);
    if (request.method !== "POST") return response.writeHead(request.method === "DELETE" ? 200 : 405).end();
    const message = JSON.parse((await request.setEncoding("utf8").toArray()).join(""));
    const reply = (result: unknown, headers = {}) =>
      response
        .writeHead(200, { "content-type": "application/json", ...headers })
        .end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));

    if (message.method === "initialize") {
      const { protocolVersion } = message.params;
      const serverInfo = { name: "fake", version: "1" };
      return reply({ protocolVersion, capabilities: { tools: {} }, serverInfo }, { "mcp-session-id": `s${++sessions}` });
    }
    if (message.method !== "tools/call") return response.writeHead(202).end();
    toolCalls.push(id);
    const answer = answers.shift()!;
    if (answer === "silence") return;
    if ("status" in answer) return response.writeHead(answer.status).end();
    return reply({ content: [{ type: "text", text: answer.text }] });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  session = createMcpSession(url, (request) => request());
});
afterEach(async () => {
  await session.close();
  server.closeAllConnections();
  server.close();
});

const call = (retry?: boolean) => session.call("search", {}, (result) => JSON.parse(JSON.stringify(result.content[0])).text, retry);

it("keeps one session until it is closed", async () => {
  answers = [{ text: "a" }, { text: "b" }, { text: "c" }];
  expect([await call(), await call()]).toEqual(["a", "b"]);
  await session.close();
  expect(await call()).toBe("c");
  expect(toolCalls).toEqual(["s1", "s1", "s2"]);
  expect(ended).toEqual(["s1"]);
});

it("tries once more in a new session after a failure", async () => {
  answers = [{ status: 502 }, { text: "ok" }, { status: 502 }, { status: 502 }, { text: "never asked" }];
  expect(await call()).toBe("ok");
  expect(toolCalls).toEqual(["s1", "s2"]);
  await expect(call()).rejects.toThrow();
  expect(toolCalls).toHaveLength(4);
  await expect(call(false)).resolves.toBe("never asked");
});

it.each<Answer>([{ status: 429 }, { text: '{"error_code":"service_busy"}' }])("does not insist when it is busy: %j", async (busy) => {
  answers = [busy, { text: "never asked" }];
  await expect(call()).rejects.toThrow(ProviderBusyError);
  expect(toolCalls).toHaveLength(1);
});

it("gives up on a server that does not answer", async () => {
  session = createMcpSession(url, (request) => request(), 500);
  answers = ["silence", { text: "ok" }, "silence", "silence"];
  expect(await call()).toBe("ok");
  await expect(call()).rejects.toThrow("No answer");
  expect(toolCalls).toHaveLength(4);
});

it("does not repeat a call whose answer cannot be used", async () => {
  answers = [{ text: "nonsense" }, { text: "never asked" }];
  const read = () => {
    throw new ProviderAnswerError("nonsense");
  };
  await expect(session.call("search", {}, read)).rejects.toThrow("nonsense");
  expect(toolCalls).toHaveLength(1);
});
