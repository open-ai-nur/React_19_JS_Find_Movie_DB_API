import { createLocalTrendsClient } from "./appwrite-dev-api";
import { appwriteEndpoint, executeMovieFunction } from "./appwrite-functions";
import type { Movie, TrendingTitle, TrendingPeriod } from "../types";

const localTrends = import.meta.env.DEV && !executeMovieFunction ? createLocalTrendsClient(appwriteEndpoint) : null;

export const isTrendingConfigured = executeMovieFunction !== null || localTrends !== null;

export async function getTrendingTitles(period: TrendingPeriod): Promise<TrendingTitle[]> {
  if (localTrends) return localTrends.getTrendingTitles(period);
  if (!executeMovieFunction) return [];

  const execution = await executeMovieFunction(`/trends?period=${period}&media=all`);

  if (execution.responseStatusCode !== 200) {
    throw new Error(`Appwrite trends request failed (${execution.responseStatusCode})`);
  }

  const response = JSON.parse(execution.responseBody) as { movies: TrendingTitle[] };
  return response.movies;
}

const comparableTitle = (value?: string) => value?.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export async function recordSearch(query: string, results: readonly Movie[]): Promise<boolean> {
  const title = comparableTitle(query);
  if (!title) return false;
  const match = results.find((result) => Number.isSafeInteger(result.id) && result.id > 0 &&
    (comparableTitle(result.title) === title || comparableTitle(result.original_title) === title));
  if (!match) return false;

  if (localTrends) return localTrends.recordSearch(query, match);
  if (!executeMovieFunction) return false;

  const execution = await executeMovieFunction("/searches", { query, eventId: crypto.randomUUID() });

  if (execution.responseStatusCode !== 204 && execution.responseStatusCode !== 429) {
    throw new Error(`Appwrite search recording failed (${execution.responseStatusCode})`);
  }
  return execution.responseStatusCode === 204;
}
