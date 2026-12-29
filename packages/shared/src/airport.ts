import { z } from "zod";

/** Our own code for "İstanbul (tümü)". IST means only İstanbul Airport (plan, section 3). */
export const ISTANBUL_ALL = "ISTA";

export interface Airport {
  code: string; // IATA code or ISTANBUL_ALL
  name: string;
  city: string;
  country: string;
}

/** "Berlin (BER)", "İstanbul (tümü)" */
export const airportLabel = ({ code, city }: Airport): string => `${city} (${code === ISTANBUL_ALL ? "tümü" : code})`;

/** Query of `GET /api/airports`, which answers with `Airport[]`, best match first. */
export const airportSearchSchema = z.object({ q: z.string().trim().min(2).max(50) });
