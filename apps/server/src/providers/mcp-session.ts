import { setTimeout } from "node:timers/promises";
import { type CallToolResult, Client, SdkHttpError, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { ProviderAnswerError, ProviderBusyError } from "./provider.ts";
import type { Throttle } from "./throttle.ts";


export interface McpSession {
  /**
   * `read` turns the result into a value or throws. A ProviderAnswerError is final, after any other
   * error the call is made once more in a new session, unless `retry` is false.
   */
  call<T>(tool: string, args: Record<string, unknown>, read: (result: CallToolResult) => T, retry?: boolean): Promise<T>;
  close(): Promise<void>;
}

/** Connects on the first call. The slowest search of the trials took 13 seconds. */
export function createMcpSession(url: string, throttle: Throttle, deadlineMs = 45_000): McpSession {
  let connection: { client: Client; transport: StreamableHTTPClientTransport } | undefined;

  async function send(tool: string, args: Record<string, unknown>): Promise<CallToolResult> {
    if (!connection) {
      const client = new Client({ name: "ucus-fiyat-alarmi", version: "1.0.0" });
      const transport = new StreamableHTTPClientTransport(new URL(url));
      connection = { client, transport };
      await client.connect(transport);
    }
    return connection.client.callTool({ name: tool, arguments: args });
  }

  const session: McpSession = {
    async call(tool, args, read, retry = true) {
      try {
        const result = await throttle(() => withDeadline(send(tool, args), deadlineMs));
        if (JSON.stringify(result.content).includes("service_busy")) throw new ProviderBusyError("service_busy");
        return read(result);
      } catch (error) {
        if (error instanceof ProviderAnswerError) throw error;
        await session.close();
        if (error instanceof ProviderBusyError) throw error;
        if (error instanceof SdkHttpError && error.status === 429) throw new ProviderBusyError("HTTP 429", { cause: error });
        if (!retry) throw error;
        return session.call(tool, args, read, false);
      }
    },
    async close() {
      const open = connection;
      connection = undefined;
      if (!open) return;
      await withDeadline(open.transport.terminateSession(), 5_000).catch(() => {});
      await open.client.close().catch(() => {});
    },
  };
  return session;
}

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  const timer = new AbortController();
  const timeout = setTimeout(ms, undefined, { signal: timer.signal }).then(() => {
    throw new Error(`No answer in ${ms / 1000} seconds`);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    timeout.catch(() => {});
    timer.abort();
  }
}
