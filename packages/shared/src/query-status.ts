export const QUERY_STATUSES = ["ok", "no_flights", "error", "busy"] as const;
export type QueryStatus = (typeof QUERY_STATUSES)[number];
