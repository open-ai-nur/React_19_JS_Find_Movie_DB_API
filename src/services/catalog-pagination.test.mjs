import assert from "node:assert/strict";
import { test } from "node:test";
import { readCatalogPage } from "./catalog-pagination.ts";

const item = (mediaType, id, popularity, vote_average = 0, release_date = "") => ({
  id, mediaType, title: `${mediaType} ${id}`, popularity, vote_average, release_date,
  poster_path: null, original_language: "en",
});

test("loads a higher ranked second movie page before emitting buffered TV items", async () => {
  const calls = [];
  const pages = {
    movie: [
      Array.from({ length: 20 }, (_, i) => item("movie", i + 1, 100 - i)),
      [item("movie", 21, 65), item("movie", 22, 40)],
    ],
    tv: [[item("tv", 1, 60), item("tv", 2, 45)]],
  };
  const load = async (type, page) => {
    calls.push([type, page]);
    return { results: pages[type][page - 1], total_pages: pages[type].length };
  };

  const first = await readCatalogPage(load, "popularity.desc");
  assert.deepEqual(first.results, pages.movie[0]);
  assert.equal(first.hasMore, true);
  assert.deepEqual(calls, [["movie", 1], ["tv", 1]]);

  const second = await readCatalogPage(load, "popularity.desc", first.cursor);
  assert.deepEqual(second.results.slice(20).map(({ mediaType, id }) => [mediaType, id]), [
    ["movie", 21], ["tv", 1], ["tv", 2], ["movie", 22],
  ]);
  assert.equal(second.hasMore, false);
  assert.deepEqual(calls, [["movie", 1], ["tv", 1], ["movie", 2]]);
});

test("compares ratings and release or premiere dates across the two sources", async () => {
  const movie = item("movie", 1, 100, 8.5, "2024-06-01");
  const series = item("tv", 1, 10, 9.0, "2025-01-01");
  const load = async (type) => ({ results: [type === "movie" ? movie : series], total_pages: 1 });
  for (const sort of ["vote_average.desc", "primary_release_date.desc"]) {
    const result = await readCatalogPage(load, sort);
    assert.deepEqual(result.results, [series, movie]);
    assert.equal(result.hasMore, false);
  }
});

test("keeps all displayed cards ordered when TMDB sends a duplicate or an out-of-order page", async () => {
  const firstMovies = Array.from({ length: 20 }, (_, i) => item("movie", i + 1, 100 - i));
  const secondMovies = [
    item("movie", 21, 65),
    item("movie", 1, 70),
    item("movie", 22, 105),
  ];
  const series = item("tv", 1, 60);
  const load = async (type, page) => type === "movie"
    ? { results: page === 1 ? firstMovies : secondMovies, total_pages: 2 }
    : { results: [series], total_pages: 1 };

  const first = await readCatalogPage(load, "popularity.desc");
  const second = await readCatalogPage(load, "popularity.desc", first.cursor);
  assert.deepEqual(second.results, [secondMovies[2], ...firstMovies, secondMovies[0], series]);
  assert.equal(second.hasMore, false);
});

test("a failed refill leaves the preceding cursor reusable", async () => {
  const movies = Array.from({ length: 20 }, (_, i) => item("movie", i + 1, 100 - i));
  const series = item("tv", 1, 60);
  const nextMovie = item("movie", 21, 45);
  let tvAttempts = 0;
  const load = async (type, page) => {
    if (type === "movie") return { results: page === 1 ? movies : [nextMovie], total_pages: 2 };
    if (page === 2 && tvAttempts++ === 0) throw new Error("Temporarily unavailable");
    return { results: page === 1 ? [series] : [item("tv", 2, 50)], total_pages: 2 };
  };

  const first = await readCatalogPage(load, "popularity.desc");
  await assert.rejects(readCatalogPage(load, "popularity.desc", first.cursor), /Temporarily unavailable/);
  const retry = await readCatalogPage(load, "popularity.desc", first.cursor);
  assert.deepEqual(retry.results.slice(20).map(({ popularity }) => popularity), [60, 50, 45]);
  assert.equal(retry.hasMore, false);
});
