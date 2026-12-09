import { getMediaKey, type MediaType, type Movie, type SortOption, type TMDBResponse } from "../types.ts";

export type CatalogItem = Movie & { popularity: number };

type CatalogSource = {
  nextPage: number | null;
  items: CatalogItem[];
};

export type CatalogCursor = {
  sources: Record<MediaType, CatalogSource>;
  results: CatalogItem[];
};

type LoadSourcePage = (
  mediaType: MediaType,
  page: number,
  sortBy: SortOption,
) => Promise<Pick<TMDBResponse<CatalogItem>, "results" | "total_pages">>;

const pageSize = 20;

function copySource(source?: CatalogSource): CatalogSource {
  return source
    ? { nextPage: source.nextPage, items: [...source.items] }
    : { nextPage: 1, items: [] };
}

function compareItems(first: CatalogItem, second: CatalogItem, sortBy: SortOption) {
  if (sortBy === "primary_release_date.desc") return (second.release_date ?? "").localeCompare(first.release_date ?? "");
  if (sortBy === "vote_average.desc") return (second.vote_average ?? 0) - (first.vote_average ?? 0);
  return (second.popularity ?? 0) - (first.popularity ?? 0);
}

export async function readCatalogPage(load: LoadSourcePage, sortBy: SortOption, previous?: CatalogCursor) {
  const movie = copySource(previous?.sources.movie);
  const tv = copySource(previous?.sources.tv);
  const previousResults = previous?.results ?? [];
  const seen = new Set(previousResults.map(getMediaKey));
  const results: CatalogItem[] = [];
  const compare = (first: CatalogItem, second: CatalogItem) => compareItems(first, second, sortBy);

  async function refill(source: CatalogSource, mediaType: MediaType) {
    const page = source.nextPage;
    if (source.items.length || page === null) return;

    const { results, total_pages } = await load(mediaType, page, sortBy);
    source.items = [...results].sort(compare);
    source.nextPage = results.length && page < Math.min(total_pages, 500) ? page + 1 : null;
  }

  while (results.length < pageSize) {
    // Both heads must be available before choosing the next item in the combined order.
    await Promise.all([refill(movie, "movie"), refill(tv, "tv")]);
    const nextMovie = movie.items[0];
    const nextSeries = tv.items[0];
    if (!nextMovie && !nextSeries) break;

    const source = !nextSeries || (nextMovie && compare(nextMovie, nextSeries) <= 0) ? movie : tv;
    const item = source.items.shift();
    if (!item) continue;

    const key = getMediaKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(item);
  }

  // TMDB can return a higher-ranked title on a later page.
  const orderedResults = [...previousResults, ...results].sort(compare);
  const sources = { movie, tv };
  const cursor = { sources, results: orderedResults };
  const hasMore = Object.values(sources).some((source) => source.items.length > 0 || source.nextPage !== null);
  return { results: orderedResults, cursor, hasMore };
}
