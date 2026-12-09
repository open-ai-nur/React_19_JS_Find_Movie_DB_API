import { useState } from "react";
import MovieDetailsModal from "./MovieDetailsModal";
import TrendingControls from "./TrendingControls";
import type { TrendingMovie, TrendingPeriod } from "../types";

interface TrendingProps {
  movies: TrendingMovie[];
  error: boolean;
  period: TrendingPeriod;
  onPeriodChange: (value: TrendingPeriod) => void;
}

const Trending = ({ movies, error, period, onPeriodChange }: TrendingProps) => {
  const [selectedMovie, setSelectedMovie] = useState<TrendingMovie | null>(null);

  return (
    <>
      {error ? (
        <section className="trending">
          <p className="text-red-500">
            ⚠️ Тренды недоступны — сервис временно недоступен.
          </p>
        </section>
      ) : (
        <section className="trending w-full overflow-hidden mt-0">
          <div className="wrapper !py-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2>Trending Movies</h2>
              <TrendingControls period={period} onPeriodChange={onPeriodChange} />
            </div>
          </div>

          {movies.length === 0 ? (
            <div className="wrapper !pt-4">
              <p className="text-gray-100/60 text-sm">
                {period === "daily"
                  ? "No searches in the last 24 hours yet. Try searching for a movie!"
                  : "No trending movies yet. Start searching!"}
              </p>
            </div>
          ) : (
            <ul className="!overflow-visible !w-max animate-[scroll-ticker_25s_linear_infinite] has-[:focus-visible]:[animation-play-state:paused]">
              {[...movies, ...movies].map((movie, index) => {
                const duplicate = index >= movies.length;
                const rank = (index % movies.length) + 1;

                return (
                  <li key={duplicate ? `dup-${movie.$id}` : movie.$id} aria-hidden={duplicate || undefined}>
                    <button
                      type="button"
                      aria-label={`View details for trending movie ${rank}`}
                      aria-haspopup="dialog"
                      tabIndex={duplicate ? -1 : undefined}
                      className="flex cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                      onMouseDown={duplicate ? (event) => event.preventDefault() : undefined}
                      onClick={() => setSelectedMovie(movie)}
                    >
                      <span className="trending-rank" aria-hidden="true">{rank}</span>
                      <img src={movie.poster_url ?? `${import.meta.env.BASE_URL}No-Poster.png`} alt="" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {selectedMovie && (
        <MovieDetailsModal
          key={selectedMovie.movie_id}
          movie={{ id: selectedMovie.movie_id, posterUrl: selectedMovie.poster_url }}
          onClose={() => setSelectedMovie(null)}
        />
      )}
    </>
  );
};

export default Trending;
