import { createHash } from "node:crypto";
import { Query } from "node-appwrite";

const posterBase = "https://image.tmdb.org/t/p/w500/";
const posterFile = /^[a-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i;
const day = 24 * 60 * 60 * 1000;

const mediaType = (row) => row.media_type === "tv" ? "tv" : "movie";

function publicTitle(row, id, count) {
  const url = row.poster_url;
  const file = typeof url === "string" && url.startsWith(posterBase)
    ? url.slice(posterBase.length).replace(/^\/+/, "")
    : "";

  return {
    $id: id,
    movie_id: row.movie_id,
    media_type: mediaType(row),
    count,
    poster_url: posterFile.test(file) ? `${posterBase}${file}` : null,
  };
}

export async function getTrends(db, { metrics, logs }, period, now, includeSeries) {
  const mediaQueries = includeSeries ? [] : [
    Query.or([Query.isNull("media_type"), Query.equal("media_type", "movie")]),
  ];
  const isVisible = (row) => row.movie_id > 0 && (includeSeries || mediaType(row) === "movie");

  if (period === "all") {
    const { rows } = await db.listRows({
      ...metrics,
      queries: [Query.greaterThan("movie_id", 0), ...mediaQueries, Query.orderDesc("count"), Query.limit(10)],
    });
    return rows.filter(isVisible).map((row, index) =>
      publicTitle(row, `all-${mediaType(row)}-${row.movie_id}-${index}`, row.count));
  }

  const { rows } = await db.listRows({
    ...logs,
    queries: [
      Query.greaterThan("$createdAt", new Date(now - day).toISOString()),
      Query.greaterThan("movie_id", 0),
      ...mediaQueries,
      Query.orderDesc("$createdAt"),
      Query.limit(500),
    ],
  });
  const titles = new Map();

  for (const row of rows) {
    if (!isVisible(row)) continue;
    const key = `${mediaType(row)}-${row.movie_id}`;
    const title = titles.get(key);
    if (title) {
      title.count += 1;
    } else {
      titles.set(key, publicTitle(row, `daily-${key}`, 1));
    }
  }

  return [...titles.values()].sort((a, b) => b.count - a.count).slice(0, 10);
}

export async function saveSearch(db, { metrics, logs }, { query, eventId }, title) {
  const file = typeof title.poster_path === "string" ? title.poster_path.replace(/^\//, "") : "";
  const data = {
    searchTerm: query,
    movie_id: title.id,
    media_type: title.media_type,
    poster_url: `${posterBase}${posterFile.test(file) ? file : "null"}`,
  };
  const metricId = createHash("sha256").update(JSON.stringify([query, title.media_type, title.id])).digest("hex").slice(0, 36);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const existingEvent = await db.listRows({ ...logs, queries: [Query.equal("$id", eventId), Query.limit(1)] });
    if (existingEvent.rows.length) return;

    const { rows } = await db.listRows({
      ...metrics,
      queries: [Query.equal("searchTerm", query), Query.limit(100)],
    });
    const metric = rows.find((row) => row.movie_id === title.id && mediaType(row) === title.media_type);
    const transaction = await db.createTransaction({ ttl: 60 });
    const transactionId = transaction.$id;

    try {
      await db.createOperations({
        transactionId,
        operations: [
          { ...logs, action: "create", rowId: eventId, data },
          metric
            ? { ...metrics, action: "increment", rowId: metric.$id, data: { column: "count", value: 1 } }
            : { ...metrics, action: "create", rowId: metricId, data: { ...data, count: 1 } },
        ],
      });
      await db.updateTransaction({ transactionId, commit: true });
      return;
    } catch (error) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => {});
      if (error.code !== 409 || attempt === 2) throw error;
    }
  }
}
