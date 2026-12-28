import { mkdir, writeFile } from "node:fs/promises";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const SOURCES = {
  enuygun: process.env.ENUYGUN_MCP_URL ?? "https://ai.enuygun.com/mcp",
  kiwi: process.env.KIWI_MCP_URL ?? "https://mcp.kiwi.com",
} as const;
type Source = keyof typeof SOURCES;

// Raw responses stay out of git, docs/fiyat-kaynagi.md holds the trimmed samples.
const OUT_DIR = "spike-output";

async function save(name: string, data: unknown): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(`${OUT_DIR}/${name}.json`, JSON.stringify(data, null, 2) + "\n");
}

async function withClient<T>(source: Source, run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: "ucus-fiyat-alarmi", version: "0.0.1" });
  const transport = new StreamableHTTPClientTransport(new URL(SOURCES[source]));
  try {
    await client.connect(transport);
    return await run(client);
  } finally {
    await transport.terminateSession().catch(() => {});
    await client.close();
  }
}

async function dumpTools(source: Source): Promise<void> {
  await withClient(source, async (client) => {
    const { tools } = await client.listTools();
    await save(`${source}-tools`, {
      server: client.getServerVersion(),
      instructions: client.getInstructions(),
      tools,
    });
    console.log(source, client.getServerVersion(), tools.map((tool) => tool.name));
  });
}

const ROUTES = [
  ["IST", "BER"],
  ["IST", "LHR"],
  ["SAW", "ADB"],
  ["ESB", "AMS"],
  ["IST", "JFK"],
  ["AYT", "DUS"],
] as const;
const DAYS_AHEAD = [30, 60, 120];
const MIN_INTERVAL_MS = 3000;

interface Search {
  origin: string;
  destination: string;
  departDate: string; // YYYY-MM-DD
  returnDate?: string;
  adults: number;
  directOnly?: boolean;
}

function dateAhead(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function dayFirst(isoDate: string, separator: string): string {
  return isoDate.split("-").reverse().join(separator);
}

let lastCallAt = 0;
async function politeCall(client: Client, name: string, args: Record<string, unknown>) {
  await new Promise((resolve) => setTimeout(resolve, lastCallAt + MIN_INTERVAL_MS - Date.now()));
  lastCallAt = Date.now();
  const result = await client.callTool({ name, arguments: args });
  // Enuygun reports errors in the body with isError: false. A busy source is never pushed further.
  if (JSON.stringify(result).includes("service_busy")) throw new Error("service_busy, stopping");
  return { args, ms: Date.now() - lastCallAt, result };
}

async function searchKiwi(client: Client, search: Search) {
  return politeCall(client, "search-flight", {
    flyFrom: search.origin,
    flyTo: search.destination,
    departureDate: dayFirst(search.departDate, "/"),
    ...(search.returnDate && { returnDate: dayFirst(search.returnDate, "/") }),
    adults: search.adults,
    ...(search.directOnly && { max_sector_stopovers: 0 }),
    currency: "TRY",
  });
}

async function searchEnuygun(client: Client, search: Search) {
  return politeCall(client, "flight_search", {
    origin: search.origin,
    destination: search.destination,
    departure_date: dayFirst(search.departDate, "."),
    ...(search.returnDate && { return_date: dayFirst(search.returnDate, ".") }),
    adults: search.adults,
    ...(search.directOnly && { direct_flight: true }),
    limit: 20,
  });
}

const SEARCH = { enuygun: searchEnuygun, kiwi: searchKiwi };

async function runMatrix(source: Source): Promise<void> {
  await withClient(source, async (client) => {
    for (const [origin, destination] of ROUTES) {
      for (const days of DAYS_AHEAD) {
        const search = { origin, destination, departDate: dateAhead(days), adults: 1 };
        const response = await SEARCH[source](client, search);
        await save(`${source}-${origin}-${destination}-${days}`, response);
        const text = JSON.stringify(response.result.structuredContent ?? response.result.content);
        console.log(origin, destination, search.departDate, `${response.ms}ms`, response.result.isError ?? false, text.slice(0, 160));
      }
    }
  });
}

// Answers the open questions of the plan: per person or total, round trip pricing, filters, empty results.
async function runChecks(source: Source): Promise<void> {
  const departDate = dateAhead(30);
  const returnDate = dateAhead(37);
  const istBer = { origin: "IST", destination: "BER", departDate, adults: 1 };
  const sawAdb = { origin: "SAW", destination: "ADB", departDate, adults: 1 };
  const checks: Record<string, Search> = {
    "oneway-1": istBer,
    "oneway-2": { ...istBer, adults: 2 },
    "return-1": { ...istBer, returnDate },
    "return-2": { ...istBer, returnDate, adults: 2 },
    "domestic-return-1": { ...sawAdb, returnDate },
    "domestic-return-2": { ...sawAdb, returnDate, adults: 2 },
    direct: { ...istBer, destination: "JFK", directOnly: true },
    "airport-name": { ...istBer, origin: "İstanbul Havalimanı" },
    "no-flights": { ...istBer, origin: "TJK", destination: "MQM", directOnly: true },
  };
  await withClient(source, async (client) => {
    for (const [name, search] of Object.entries(checks)) {
      const response = await SEARCH[source](client, search);
      await save(`${source}-check-${name}`, response);
      console.log(source, name, `${response.ms}ms`, response.result.isError ?? false);
    }
  });
}

type Response = Awaited<ReturnType<typeof politeCall>>;

function enuygunPayload(response: Response) {
  const block = response.result.content[0];
  if (block?.type !== "text") throw new Error("Expected a text block");
  return JSON.parse(block.text);
}

// Repeats the same searches in fresh sessions to see how much a price moves without a real change.
async function runStability(): Promise<void> {
  const departDate = dateAhead(30);
  const rows: unknown[] = [];
  for (let session = 1; session <= 5; session++) {
    await withClient("enuygun", async (client) => {
      for (const [origin, destination] of [["IST", "BER"], ["SAW", "ADB"]] as const) {
        const response = await searchEnuygun(client, { origin, destination, departDate, adults: 1 });
        const flights = enuygunPayload(response).data.flights.departure;
        const prices = flights.slice(0, 4).map((f: Record<string, string>) => `${f.flight_numbers} ${f.price}`);
        rows.push({ session, at: new Date(lastCallAt).toISOString(), origin, destination, prices });
        console.log(session, origin, destination, prices.join(" | "));
      }
    });
  }
  await save("enuygun-stability", rows);
}

// Booking links: fresh one way, fresh round trip, and an old search id used from a new session.
async function runLinks(): Promise<void> {
  const search = { origin: "IST", destination: "BER", departDate: dateAhead(30), adults: 1 };
  const allocate = async (client: Client, name: string, flightIds: string[], requestId: string) => {
    const response = await politeCall(client, "flight_allocate", { flight_ids: flightIds, request_id: requestId });
    await save(`enuygun-link-${name}`, { at: new Date(lastCallAt).toISOString(), ...response });
    console.log(name, JSON.stringify(enuygunPayload(response)).slice(0, 700));
  };
  let oneWay = { id: "", requestId: "" };
  await withClient("enuygun", async (client) => {
    const { data } = enuygunPayload(await searchEnuygun(client, search));
    oneWay = { id: data.flights.departure[0].enuid, requestId: data.request_id };
    await allocate(client, "oneway", [oneWay.id], oneWay.requestId);

    const back = enuygunPayload(await searchEnuygun(client, { ...search, returnDate: dateAhead(37) })).data;
    const { departure_flight_id, return_flight_id } = back.round_trip.cheapest;
    await allocate(client, "return", [departure_flight_id, return_flight_id], back.request_id);
  });
  await withClient("enuygun", (client) => allocate(client, "new-session", [oneWay.id], oneWay.requestId));
}

const [command, sourceArg] = process.argv.slice(2);
if (!(sourceArg === "enuygun" || sourceArg === "kiwi")) {
  throw new Error("Usage: pnpm spike:prices <tools|matrix|checks|stability|links> <enuygun|kiwi>");
}
if (command === "tools") await dumpTools(sourceArg);
else if (command === "matrix") await runMatrix(sourceArg);
else if (command === "checks") await runChecks(sourceArg);
else if (command === "stability") await runStability();
else if (command === "links") await runLinks();
else throw new Error(`Unknown command: ${command}`);
