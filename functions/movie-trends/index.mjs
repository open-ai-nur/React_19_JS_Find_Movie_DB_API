import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { Client, Query, TablesDB } from "node-appwrite";
import { getTrends, saveSearch } from "./statistics.mjs";
import { fetchTmdb, getMediaUrl, isMediaPath, normalizeSearchTerm } from "./tmdb.mjs";

const minute = 60_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const comparableTitle = (value) => typeof value === "string"
  ? value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()
  : null;

function parseSearch(body) {
  if (typeof body !== "string" || Buffer.byteLength(body) > 1024) return null;

  try {
    const payload = JSON.parse(body);
    if (typeof payload?.eventId !== "string" || !uuid.test(payload.eventId)) return null;
    const query = normalizeSearchTerm(payload.query);
    if (!query) return null;

    return { query, eventId: payload.eventId.toLowerCase() };
  } catch {
    return null;
  }
}

async function takeRateLimitSlot(db, table, ip, secret, now, catalogRequest) {
  const window = Math.floor(now / minute);
  const bucket = catalogRequest ? "movies" : "trends";
  const rowId = createHmac("sha256", secret).update(`${window}:${bucket}:${ip}`).digest("hex").slice(0, 36);

  try {
    await db.createRow({ ...table, rowId, data: { count: 1 } });
    return true;
  } catch (error) {
    if (error.code !== 409) throw error;
  }

  const { count } = await db.incrementRowColumn({ ...table, rowId, column: "count", value: 1 });
  return count <= (catalogRequest ? 60 : 30);
}

export default async ({ req, res, error }) => {
  const scheduled = req.headers["x-appwrite-trigger"] === "schedule";
  const reading = req.method === "GET" && req.path === "/trends";
  const writing = req.method === "POST" && req.path === "/searches";
  const catalogRequest = req.method === "GET" && isMediaPath(req.path);
  const now = Date.now();

  if (!scheduled && !reading && !writing && !catalogRequest) return res.json({ error: "Route not found" }, 404);

  const period = req.query?.period;
  if (reading && period !== "all" && period !== "daily") {
    return res.json({ error: "Invalid trend period" }, 400);
  }

  const search = writing ? parseSearch(req.bodyText) : null;
  if (writing && !search) return res.json({ error: "Invalid search event" }, 400);

  const mediaUrl = catalogRequest ? getMediaUrl(req.path, req.query, now) : null;
  if (catalogRequest && !mediaUrl) return res.json({ error: "Invalid catalog request" }, 400);

  const ip = req.headers["x-appwrite-client-ip"];
  if (!scheduled && (typeof ip !== "string" || !isIP(ip))) {
    return res.json({ error: "Missing client address" }, 400);
  }

  const {
    APPWRITE_FUNCTION_API_ENDPOINT: endpoint,
    APPWRITE_FUNCTION_PROJECT_ID: projectId,
    DATABASE_ID: databaseId,
    METRICS_TABLE_ID: metricsId,
    SEARCH_LOGS_TABLE_ID: logsId,
    RATE_LIMIT_TABLE_ID: limitsId,
    RATE_LIMIT_SECRET: rateLimitSecret,
    TMDB_READ_ACCESS_TOKEN: tmdbToken,
  } = process.env;
  const key = req.headers["x-appwrite-key"];

  if (!endpoint || !projectId || !key || !databaseId || !metricsId || !logsId || !limitsId ||
      !rateLimitSecret || rateLimitSecret.length < 32 || ((writing || catalogRequest) && !tmdbToken)) {
    error("Missing movie-trends configuration");
    return res.json({ error: "Statistics unavailable" }, 503);
  }

  const db = new TablesDB(new Client().setEndpoint(endpoint).setProject(projectId).setKey(key));
  const tables = {
    metrics: { databaseId, tableId: metricsId },
    logs: { databaseId, tableId: logsId },
  };
  const limits = { databaseId, tableId: limitsId };

  try {
    if (scheduled) {
      const cutoff = new Date(now - 2 * 60 * minute).toISOString();
      const queries = [Query.lessThan("$createdAt", cutoff), Query.limit(100)];
      for (let batch = 0; batch < 10; batch += 1) {
        const { rows } = await db.deleteRows({ ...limits, queries });
        if (rows.length < 100) break;
      }
      return res.empty();
    }

    if (!await takeRateLimitSlot(db, limits, ip, rateLimitSecret, now, catalogRequest)) {
      return res.json({ error: "Too many requests" }, 429, {
        "retry-after": String(Math.ceil((minute - now % minute) / 1000)),
      });
    }

    if (reading) {
      const movies = await getTrends(db, tables, period, now, req.query?.media === "all");
      return res.json({ movies }, 200);
    }

    if (mediaUrl) {
      const data = await fetchTmdb(mediaUrl, tmdbToken);
      if (req.path === "/search/multi") {
        if (!Array.isArray(data?.results)) throw new Error("Invalid TMDB search response");
        const results = data.results.filter((item) => item?.media_type === "movie" || item?.media_type === "tv");
        return res.json({ ...data, results }, 200);
      }
      return res.json(data, 200);
    }

    const searchUrl = getMediaUrl("/search/multi", { query: search.query }, now);
    const data = await fetchTmdb(searchUrl, tmdbToken).catch((cause) => {
      error(`TMDB search attribution failed (${cause.code ?? cause.name})`);
      return null;
    });
    const results = Array.isArray(data?.results) ? data.results : [];
    const title = comparableTitle(search.query);
    const match = results.find((item) => {
      if (!Number.isSafeInteger(item?.id) || item.id <= 0) return false;
      if (item.media_type === "movie") {
        return comparableTitle(item.title) === title || comparableTitle(item.original_title) === title;
      }
      if (item.media_type === "tv") {
        return comparableTitle(item.name) === title || comparableTitle(item.original_name) === title;
      }
      return false;
    });
    if (match) await saveSearch(db, tables, search, match);
    return res.empty();
  } catch (cause) {
    error(`Movie statistics request failed (${cause.code ?? cause.name})`);
    return res.json({ error: "Statistics unavailable" }, 503);
  }
};
