/**
 * Writes apps/server/src/airports/airports.json from the public domain OurAirports data.
 *
 *   node scripts/generate-airports.ts path/to/airports.csv
 *
 * The file comes from https://davidmegginson.github.io/ourairports-data/airports.csv
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { AirportRow } from "../apps/server/src/airports/airports.ts";
import { TURKISH_CITIES } from "./turkish-cities.ts";

const SIZES = ["large_airport", "medium_airport", "small_airport"];
const NAMES: Record<string, string> = { SAW: "Sabiha Gökçen Havalimanı" };

const csvPath = process.argv[2];
if (!csvPath) throw new Error("Usage: node scripts/generate-airports.ts path/to/airports.csv");

const [header = [], ...lines] = parseCsv(readFileSync(csvPath, "utf8"));
const airports = lines
  .map((line) => Object.fromEntries(header.map((key, index) => [key, line[index] ?? ""])))
  .filter((row) => row.scheduled_service === "yes" && /^[A-Z]{3}$/.test(row.iata_code ?? "") && SIZES.includes(row.type ?? ""));

const turkishCity = new Map<string, string>();
for (const [city, codes] of Object.entries(TURKISH_CITIES)) {
  for (const code of codes.split(" ")) {
    if (turkishCity.has(code)) throw new Error(`${code} is listed under two cities`);
    turkishCity.set(code, city);
  }
}

const rows = new Map<string, AirportRow>();
for (const airport of airports) {
  const code = airport.iata_code!;
  const originalCity = airport.municipality!.split(/[(,/]/)[0]!.trim();
  const name = NAMES[code] ?? airport.name!.replace(/( International)? Airport$/, " Havalimanı");
  const city = turkishCity.get(code) ?? (originalCity || name);
  rows.set(code, [code, name, city, originalCity === city ? "" : originalCity, airport.iso_country!, SIZES.indexOf(airport.type!)]);
}

const missing = [...turkishCity.keys()].filter((code) => !rows.has(code));
if (missing.length > 0) throw new Error(`Not in the data, remove from turkish-cities.ts: ${missing.join(" ")}`);

const order = [...turkishCity.keys(), ...[...rows.keys()].filter((code) => !turkishCity.has(code)).sort()];
const json = order.map((code) => JSON.stringify(rows.get(code))).join(",\n");
writeFileSync(new URL("../apps/server/src/airports/airports.json", import.meta.url), `[\n${json}\n]\n`);
console.log(`${rows.size} airports written`);

function parseCsv(text: string): string[][] {
  const table: string[][] = [[]];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    const row = table.at(-1)!;
    row.push(quoted?.replaceAll('""', '"') ?? plain ?? "");
    if (end === "") break;
    if (end !== ",") table.push([]);
  }
  return table.filter((row) => row.length > 1);
}
