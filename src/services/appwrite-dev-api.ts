import { Client, Databases, ID, Query, type Models } from "appwrite";
import { getMediaKey, type MediaType, type Movie, type TrendingTitle, type TrendingPeriod } from "../types";

type SearchDocument = Models.Document & {
  movie_id: number;
  media_type?: MediaType | null;
  poster_url: string;
  count?: number;
};

const posterBase = "https://image.tmdb.org/t/p/w500/";

function toTrendingTitle(document: SearchDocument): TrendingTitle {
  const posterFile = document.poster_url?.startsWith(posterBase)
    ? document.poster_url.slice(posterBase.length).replace(/^\/+/, "")
    : "";

  return {
    $id: document.$id,
    movie_id: document.movie_id,
    media_type: document.media_type ?? "movie",
    count: document.count ?? 0,
    poster_url: /^[\w-]+\.(?:jpe?g|png|webp)$/i.test(posterFile) ? `${posterBase}${posterFile}` : null,
  };
}

export function createLocalTrendsClient(endpoint: string) {
  const {
    VITE_APPWRITE_PROJECT_ID: projectId,
    VITE_APPWRITE_DATABASE_ID: databaseId,
    VITE_APPWRITE_COLLECTION_ID: metricsId,
    VITE_APPWRITE_COLLECTION_LOGS_ID: logsId,
  } = import.meta.env;
  if (!projectId || !databaseId || !metricsId || !logsId) return null;

  const db = new Databases(new Client().setEndpoint(endpoint).setProject(projectId));

  const getTrendingTitles = async (period: TrendingPeriod): Promise<TrendingTitle[]> => {
    if (period === "all") {
      const { documents } = await db.listDocuments<SearchDocument>(databaseId, metricsId, [
        Query.orderDesc("count"),
        Query.limit(10),
      ]);
      return documents.map(toTrendingTitle);
    }

    const cutoff = new Date(Date.now() - 86_400_000).toISOString();
    const { documents } = await db.listDocuments<SearchDocument>(databaseId, logsId, [
      Query.greaterThan("$createdAt", cutoff),
      Query.greaterThan("movie_id", 0),
      Query.orderDesc("$createdAt"),
      Query.limit(500),
    ]);
    const byTitle = new Map<string, TrendingTitle>();

    for (const document of documents) {
      const key = getMediaKey({ id: document.movie_id, mediaType: document.media_type ?? "movie" });
      const title = byTitle.get(key);
      if (title) title.count += 1;
      else byTitle.set(key, { ...toTrendingTitle(document), count: 1 });
    }

    return [...byTitle.values()].sort((a, b) => b.count - a.count).slice(0, 10);
  };

  const recordSearch = async (query: string, title: Movie): Promise<boolean> => {
    const data = {
      searchTerm: query,
      movie_id: title.id,
      media_type: title.mediaType ?? "movie",
      poster_url: `${posterBase}${title.poster_path?.replace(/^\//, "") ?? "null"}`,
    };

    const { documents } = await db.listDocuments<SearchDocument>(databaseId, metricsId, [
      Query.equal("searchTerm", query),
      Query.limit(100),
    ]);
    const metric = documents.find((document) =>
      document.movie_id === data.movie_id && (document.media_type ?? "movie") === data.media_type);

    await Promise.all([
      metric
        ? db.incrementDocumentAttribute(databaseId, metricsId, metric.$id, "count", 1)
        : db.createDocument(databaseId, metricsId, ID.unique(), { ...data, count: 1 }),
      db.createDocument(databaseId, logsId, ID.unique(), data),
    ]);
    return true;
  };

  return { getTrendingTitles, recordSearch };
}
