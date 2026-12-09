import { useState, useEffect, useRef, useCallback } from "react";
import Search from "../components/Search";
import Spinner from "../components/Spinner";
import MovieCard from "../components/MovieCard";
import Trending from "../components/Trending";
import { fetchCatalogPage, searchTitles, SORT_OPTIONS } from "../services/tmdb-api";
import type { CatalogCursor } from "../services/catalog-pagination";
import { useDebounce } from "react-use";
import SortControls from "../components/SortControls";
import { getTrendingTitles, isTrendingConfigured, recordSearch } from "../services/appwrite-api";
import { getMediaKey, type Movie, type SortOption, type TrendingTitle, type TrendingPeriod } from "../types";

const Home = () => {
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [movieList, setMovieList] = useState<Movie[]>([]); // Пустой массив "поле состояния", в которое можно получить данные с API
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true); // "Состояние загрузки" во время получении данных с API
  const [trendingTitles, setTrendingTitles] = useState<TrendingTitle[]>([]);
  const [trendingError, setTrendingError] = useState(false); // Флаг ошибки Appwrite
  const [trendingPeriod, setTrendingPeriod] = useState<TrendingPeriod>("all"); // Период трендов
  const [trendingRevision, setTrendingRevision] = useState(0);
  const [page, setPage] = useState(1); // Текущая страница результатов
  const [hasMore, setHasMore] = useState(false); // Есть ли еще страницы с результатами
  const [sortBy, setSortBy] = useState<SortOption>(SORT_OPTIONS.POPULAR); // Текущая сортировка discover
  const catalogCursor = useRef<CatalogCursor | undefined>(undefined);
  const nextPageRef = useRef<HTMLDivElement>(null);

  // Хук отложенного поискового запроса на 1 сек
  // Для предотвращения перегрузки запросами апи
  // Сброс page, movieList и hasMore происходит здесь, а не в отдельном эффекте
  useDebounce(() => {
    const nextTerm = searchTerm.trim();
    if (nextTerm === debouncedSearchTerm) return;
    setPage(1);
    setHasMore(false);
    setIsLoading(true);
    setDebouncedSearchTerm(nextTerm);
    if (nextTerm) setMovieList([]);
  }, 1000, [searchTerm]);

  // Сброс при смене сортировки
  const handleSortChange = useCallback((newSort: SortOption) => {
    if (newSort === sortBy) return;
    setSortBy(newSort);
    setPage(1);
    setHasMore(false);
    setIsLoading(true);
  }, [sortBy]);

  // Переключение периода трендов
  const handleTrendingPeriodChange = useCallback((period: TrendingPeriod) => {
    if (period === trendingPeriod) return;
    setTrendingTitles([]);
    setTrendingPeriod(period);
    setTrendingError(false);
  }, [trendingPeriod]);

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      setIsLoading(true);
      setErrorMessage("");
      try {
        const data = debouncedSearchTerm
          ? await searchTitles(debouncedSearchTerm, page)
          : await fetchCatalogPage(sortBy, page === 1 ? undefined : catalogCursor.current);
        if (cancelled) return;

        if ("cursor" in data) {
          catalogCursor.current = data.cursor;
          setHasMore(data.hasMore);
          setMovieList(data.results);
          return;
        }

        setHasMore(page < Math.min(data.total_pages, 500));

        setMovieList(prev => {
          const newList = page === 1 ? data.results : [...prev, ...data.results];
          return [...new Map(newList.map((item) => [getMediaKey(item), item])).values()];
        });

        if (page === 1) {
          void recordSearch(debouncedSearchTerm, data.results)
            .then((affectsTrending) => {
              if (affectsTrending) setTrendingRevision((revision) => revision + 1);
            })
            .catch((error: unknown) => {
              console.error("Error recording search statistics", error);
            });
        }
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : "Error loading titles");
        if (page === 1) setMovieList([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [debouncedSearchTerm, page, sortBy]);

  useEffect(() => {
    const target = nextPageRef.current;
    if (!target || isLoading || !hasMore || errorMessage) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      setIsLoading(true);
      setPage((current) => current + 1);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [isLoading, hasMore, errorMessage]);

  useEffect(() => {
    let cancelled = false;
    void getTrendingTitles(trendingPeriod).then((titles) => {
      if (cancelled) return;
      setTrendingTitles(titles);
      setTrendingError(false);
    }).catch((error: unknown) => {
      if (cancelled) return;
      console.error("Error fetching trending movies", error);
      setTrendingError(true);
    });
    return () => { cancelled = true; };
  }, [trendingPeriod, trendingRevision]);

  return (
    <main className="main-content">
      <div className="pattern" />

      <div className="wrapper lg:pb-0 pb-3">
        <header className="mt-0">
          <img src={`${import.meta.env.BASE_URL}hero-img.png`} alt="Hero Banner" className="relative -z-1 lg:-mb-16 lg:-mt-16 -mb-8"/>
          <h1 className="sm:text-6xl">
            Find <span className="text-gradient">Movies</span> You'll Enjoy
            Without the Hassle
          </h1>
        </header>
      </div>

      {isTrendingConfigured && (
        <Trending
          titles={trendingTitles}
          error={trendingError}
          period={trendingPeriod}
          onPeriodChange={handleTrendingPeriodChange}
        />
      )}

      <div className="wrapper pt-0">
        <section className="all-movies">
          <Search searchTerm={searchTerm} setSearchTerm={setSearchTerm} />
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h2 className="!mb-0">{debouncedSearchTerm ? "Search Results" : "Movies & TV Series"}</h2>
            <SortControls
              sortBy={sortBy}
              onSortChange={handleSortChange}
              disabled={!!debouncedSearchTerm}
            />
          </div>
          {errorMessage && <p className="text-red-500">{errorMessage}</p>}
          {!isLoading && !hasMore && !errorMessage && movieList.length === 0 && (
            <p className="text-gray-100">No movies or TV series found.</p>
          )}

          <ul className={isLoading ? "opacity-50 pointer-events-none transition-opacity duration-300" : "transition-opacity duration-300"}>
            {movieList.map((movie) => <MovieCard key={getMediaKey(movie)} movie={movie} />)}
          </ul>

          {hasMore && !isLoading && !errorMessage && (
            <div className="h-px" ref={nextPageRef} aria-hidden="true" />
          )}
          {isLoading && (
            <div className="mt-8 flex justify-center">
              <Spinner />
            </div>
          )}
        </section>
      </div>
    </main>
  );
};

export default Home;
