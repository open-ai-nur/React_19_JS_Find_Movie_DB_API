import assert from "node:assert/strict";
import { test } from "node:test";
import { TablesDB } from "node-appwrite";
import handleRequest from "./index.mjs";

Object.assign(process.env, {
  APPWRITE_FUNCTION_API_ENDPOINT: "https://appwrite.test/v1",
  APPWRITE_FUNCTION_PROJECT_ID: "project",
  DATABASE_ID: "stats",
  METRICS_TABLE_ID: "metrics",
  SEARCH_LOGS_TABLE_ID: "search_logs",
  RATE_LIMIT_TABLE_ID: "rate_limits",
  RATE_LIMIT_SECRET: "test-secret-not-used-outside-test-suite",
  TMDB_READ_ACCESS_TOKEN: "test-token",
});

const eventId = "ea9b1f07-6a65-4119-b9b6-552bac51b5ee";
const search = { method: "POST", path: "/searches", bodyText: JSON.stringify({ query: "Dune", eventId }) };

function request(req, onError = (message) => { throw new Error(message); }) {
  const headers = { "x-appwrite-key": "test-key", "x-appwrite-client-ip": "192.0.2.10", ...req.headers };
  return handleRequest({
    req: { ...req, headers },
    res: { json: (body, status, headers) => ({ body, status, headers }), empty: () => ({ status: 204 }) },
    error: onError,
  });
}

test("rejects malformed search events before making network requests", async (t) => {
  const createRow = t.mock.method(TablesDB.prototype, "createRow");
  assert.equal((await request({ ...search, bodyText: '{"query":"Dune"}' })).status, 400);
  assert.equal(createRow.mock.callCount(), 0);
});

test("validates catalog inputs and forwards only approved parameters to TMDB", async (t) => {
  const createRow = t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.origin, "https://api.themoviedb.org");
    assert.equal(url.pathname, "/3/discover/movie");
    assert.equal(url.searchParams.get("sort_by"), "vote_average.desc");
    assert.equal(url.searchParams.get("vote_count.gte"), "10000");
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(url.searchParams.has("api_key"), false);
    assert.equal(options.headers.authorization, "Bearer test-token");
    return Response.json({ page: 2, results: [{ id: 7 }] });
  });

  const catalog = { method: "GET", path: "/discover/movie" };
  assert.equal((await request({ ...catalog, query: { page: "501" } })).status, 400);
  assert.equal(createRow.mock.callCount(), 0);

  const response = await request({
    ...catalog,
    query: { page: "2", sort_by: "vote_average.desc", "vote_count.gte": "0", api_key: "ignored" },
  });
  assert.deepEqual(response, { status: 200, headers: undefined, body: { page: 2, results: [{ id: 7 }] } });
});

test("applies the same vote thresholds to the TV catalog and uses its premiere date", async (t) => {
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.pathname, "/3/discover/tv");
    assert.equal(url.searchParams.get("page"), "2");
    return Response.json({ page: 2, results: [] });
  });
  const catalog = { method: "GET", path: "/discover/tv" };

  const topRated = await request({
    ...catalog,
    query: { page: "2", sort_by: "vote_average.desc", "vote_count.gte": "0" },
  });
  assert.equal(topRated.status, 200);
  const ratedParams = fetch.mock.calls[0].arguments[0].searchParams;
  assert.equal(ratedParams.get("sort_by"), "vote_average.desc");
  assert.equal(ratedParams.get("vote_count.gte"), "10000");

  const newest = await request({
    ...catalog,
    query: { page: "2", sort_by: "first_air_date.desc", "first_air_date.lte": "9999-12-31" },
  });
  assert.equal(newest.status, 200);
  const newestParams = fetch.mock.calls[1].arguments[0].searchParams;
  assert.equal(newestParams.get("sort_by"), "first_air_date.desc");
  assert.equal(newestParams.get("vote_count.gte"), "100");
  assert.equal(newestParams.get("first_air_date.lte"), new Date().toISOString().slice(0, 10));
  assert.equal(newestParams.has("primary_release_date.lte"), false);
  assert.equal((await request({ ...catalog, query: { sort_by: "primary_release_date.desc" } })).status, 400);
});

test("searches movies and series together while preserving upstream pagination", async (t) => {
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  const movie = { id: 7, media_type: "movie", title: "The Last of Us: One Night Live" };
  const series = { id: 7, media_type: "tv", name: "The Last of Us" };
  const person = { id: 9, media_type: "person", name: "Actor" };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.pathname, "/3/search/multi");
    assert.equal(url.searchParams.get("query"), "The Last of Us");
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(url.searchParams.has("api_key"), false);
    return Response.json({ results: [person, series, movie], page: 2, total_pages: 4, total_results: 60 });
  });

  const response = await request({
    method: "GET", path: "/search/multi", query: { query: " The Last of Us ", page: "2", api_key: "ignored" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { results: [series, movie], page: 2, total_pages: 4, total_results: 60 });
});

test("loads series details without requesting any seasons or episodes", async (t) => {
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  const series = { id: 7, name: "The Last of Us", number_of_seasons: 2 };
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.pathname, "/3/tv/7");
    assert.equal(url.searchParams.get("language"), "en-US");
    assert.equal(url.searchParams.has("append_to_response"), false);
    return Response.json(series);
  });

  const response = await request({ method: "GET", path: "/tv/7", query: { append_to_response: "season/1" } });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, series);
  assert.equal((await request({ method: "GET", path: "/tv/7/season/1/episode/1" })).status, 404);
  assert.equal(fetch.mock.callCount(), 1);
});

test("rejects requests beyond the per-IP limit before contacting TMDB", async (t) => {
  t.mock.method(TablesDB.prototype, "createRow", async () => {
    throw Object.assign(new Error("Already exists"), { code: 409 });
  });
  t.mock.method(TablesDB.prototype, "incrementRowColumn", async (params) => {
    assert.equal(params.tableId, "rate_limits");
    assert.equal(params.value, 1);
    return { count: 31 };
  });
  const fetch = t.mock.method(globalThis, "fetch");

  const response = await request(search);
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers["retry-after"]) > 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("keeps films and series with the same ID separate in the daily aggregate", async (t) => {
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  t.mock.method(TablesDB.prototype, "listRows", async ({ tableId, queries }) => {
    assert.equal(tableId, "search_logs");
    assert.match(queries[0], /\$createdAt/);
    assert.match(queries[1], /movie_id/);
    return { rows: [
      { movie_id: 7, searchTerm: "private text", poster_url: "https://image.tmdb.org/t/p/w500//movie.jpg" },
      { movie_id: 7, media_type: "tv", searchTerm: "a series", poster_url: "https://image.tmdb.org/t/p/w500/series.jpg" },
      { movie_id: 0, searchTerm: "a series query", poster_url: "https://image.tmdb.org/t/p/w500/null" },
      { movie_id: 7, searchTerm: "another phrase" },
      { movie_id: 8, searchTerm: "third phrase", poster_url: "https://example.test/tracker.jpg" },
    ] };
  });

  const response = await request({ method: "GET", path: "/trends", query: { period: "daily", media: "all" } });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.movies, [
    { $id: "daily-movie-7", count: 2, movie_id: 7, media_type: "movie", poster_url: "https://image.tmdb.org/t/p/w500/movie.jpg" },
    { $id: "daily-tv-7", count: 1, movie_id: 7, media_type: "tv", poster_url: "https://image.tmdb.org/t/p/w500/series.jpg" },
    { $id: "daily-movie-8", count: 1, movie_id: 8, media_type: "movie", poster_url: null },
  ]);
});

test("keeps old trend clients film-only and omits raw search phrases", async (t) => {
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  t.mock.method(TablesDB.prototype, "listRows", async ({ tableId }) => {
    assert.equal(tableId, "metrics");
    return { rows: [
      { $id: "internal-id", searchTerm: "private text", movie_id: 7, count: 28 },
      { $id: "internal-tv", searchTerm: "series title", movie_id: 7, media_type: "tv", count: 14 },
    ] };
  });

  const response = await request({ method: "GET", path: "/trends", query: { period: "all" } });
  assert.deepEqual(response.body.movies, [{ $id: "all-movie-7-0", movie_id: 7, media_type: "movie", count: 28, poster_url: null }]);

  const mixed = await request({ method: "GET", path: "/trends", query: { period: "all", media: "all" } });
  assert.deepEqual(mixed.body.movies, [
    { $id: "all-movie-7-0", movie_id: 7, media_type: "movie", count: 28, poster_url: null },
    { $id: "all-tv-7-1", movie_id: 7, media_type: "tv", count: 14, poster_url: null },
  ]);
});

test("attributes Undone to the exact series instead of the earlier partial film result", async (t) => {
  const similar = { id: 56743, media_type: "movie", title: "Elena Undone" };
  const series = { id: 86340, media_type: "tv", name: "Undone", poster_path: "/undone.jpg" };
  const sameTitle = { id: 743400, media_type: "movie", title: "Undone" };
  const fetch = t.mock.method(globalThis, "fetch", async (url) => Response.json({
    results: [similar, series, sameTitle],
  }));
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  t.mock.method(TablesDB.prototype, "listRows", async ({ tableId }) => ({
    rows: tableId === "metrics" ? [{ $id: "film-with-same-id", movie_id: 86340 }] : [],
  }));
  t.mock.method(TablesDB.prototype, "createTransaction", async () => ({ $id: "transaction" }));
  const createOperations = t.mock.method(TablesDB.prototype, "createOperations", async ({ operations }) => {
    const data = { searchTerm: "Undone", movie_id: 86340, media_type: "tv", poster_url: "https://image.tmdb.org/t/p/w500/undone.jpg" };
    assert.deepEqual(operations[0], { databaseId: "stats", tableId: "search_logs", action: "create", rowId: eventId, data });
    assert.equal(operations[1].action, "create");
    assert.equal(operations[1].tableId, "metrics");
    assert.deepEqual(operations[1].data, { ...data, count: 1 });
  });
  const commit = t.mock.method(TablesDB.prototype, "updateTransaction", async () => ({}));

  const undone = { ...search, bodyText: JSON.stringify({ query: "Undone", eventId }) };
  assert.equal((await request(undone)).status, 204);
  assert.equal(createOperations.mock.callCount(), 1);
  assert.equal(commit.mock.calls[0].arguments[0].commit, true);
  assert.equal(fetch.mock.calls[0].arguments[0].pathname, "/3/search/multi");
});

test("skips writing partial matches and empty results", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => Response.json({
    results: url.searchParams.get("query") === "Elena"
      ? [{ id: 56743, media_type: "movie", title: "Elena Undone", original_title: "Elena Undone" }]
      : [],
  }));
  const createRow = t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  const listRows = t.mock.method(TablesDB.prototype, "listRows", async () => ({ rows: [{ $id: eventId }] }));

  const missedId = "e726165b-307c-4c26-8469-5dd4e9588aa1";
  assert.equal((await request({ ...search, bodyText: JSON.stringify({ query: "Elena", eventId }) })).status, 204);
  assert.equal((await request({ ...search, bodyText: JSON.stringify({ query: "No matches", eventId: missedId }) })).status, 204);
  assert(createRow.mock.calls.every(({ arguments: [{ tableId }] }) => tableId === "rate_limits"));
  assert.equal(listRows.mock.callCount(), 0);
});

test("skips writing the query when TMDB cannot verify it", async (t) => {
  const errors = [];
  t.mock.method(globalThis, "fetch", async () => { throw new Error("TMDB unavailable"); });
  const createRow = t.mock.method(TablesDB.prototype, "createRow", async () => ({}));
  const response = await request(search, (message) => errors.push(message));
  assert.equal(response.status, 204);
  assert.deepEqual(errors, ["TMDB search attribution failed (Error)"]);
  assert.deepEqual(createRow.mock.calls.map(({ arguments: [{ tableId }] }) => tableId), ["rate_limits"]);
});

test("validates the movie with TMDB and records each event exactly once", async (t) => {
  let saved = false;
  let commits = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.hostname, "api.themoviedb.org");
    assert.equal(url.pathname, "/3/search/multi");
    assert.equal(url.searchParams.get("query"), "Dune");
    return Response.json({ results: [
      { id: 55, media_type: "person", name: "Dune" },
      { id: 42, media_type: "movie", title: "Дюна", original_title: "DUNE", poster_path: "/dune.jpg" },
    ] });
  });
  t.mock.method(TablesDB.prototype, "createRow", async () => ({ count: 1 }));
  t.mock.method(TablesDB.prototype, "listRows", async ({ tableId }) => ({
    rows: tableId === "metrics" ? [
      { $id: "old-mismatch", movie_id: 84 },
      { $id: "existing-metric", movie_id: 42 },
    ] : saved ? [{ $id: eventId }] : [],
  }));
  t.mock.method(TablesDB.prototype, "createTransaction", async ({ ttl }) => {
    assert.equal(ttl, 60);
    return { $id: "transaction" };
  });
  t.mock.method(TablesDB.prototype, "createOperations", async ({ transactionId, operations }) => {
    assert.equal(transactionId, "transaction");
    assert.deepEqual(operations, [
      {
        databaseId: "stats", tableId: "search_logs", action: "create", rowId: eventId,
        data: { searchTerm: "Dune", movie_id: 42, media_type: "movie", poster_url: "https://image.tmdb.org/t/p/w500/dune.jpg" },
      },
      {
        databaseId: "stats", tableId: "metrics", action: "increment", rowId: "existing-metric",
        data: { column: "count", value: 1 },
      },
    ]);
  });
  t.mock.method(TablesDB.prototype, "updateTransaction", async ({ commit }) => {
    assert.equal(commit, true);
    saved = true;
    commits += 1;
  });

  const forgedBody = JSON.stringify({ query: "Dune", eventId, movie_id: 9001 });
  assert.equal((await request({ ...search, bodyText: forgedBody })).status, 204);
  assert.equal((await request(search)).status, 204);
  assert.equal(commits, 1);
});
