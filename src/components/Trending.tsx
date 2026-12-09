import { useLayoutEffect, useRef, useState } from "react";
import MovieDetailsModal from "./MovieDetailsModal";
import TrendingControls from "./TrendingControls";
import { getMediaKey, type TrendingTitle, type TrendingPeriod } from "../types";

interface TrendingProps {
  titles: TrendingTitle[];
  error: boolean;
  period: TrendingPeriod;
  onPeriodChange: (value: TrendingPeriod) => void;
}

const fallbackPoster = `${import.meta.env.BASE_URL}No-Poster.png`;

const Trending = ({ titles, error, period, onPeriodChange }: TrendingProps) => {
  const [selectedTitle, setSelectedTitle] = useState<TrendingTitle | null>(null);
  const [minimumCycleWidth, setMinimumCycleWidth] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const list = listRef.current;
    if (error || !viewport || !list) return;

    const cards = Array.from(list.querySelectorAll("button"));
    const measure = () => {
      const widestCard = Math.max(...cards.map((card) => card.getBoundingClientRect().width));
      // Separate matching cards by a full viewport plus the widest card.
      setMinimumCycleWidth(viewport.getBoundingClientRect().width + widestCard);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [error, titles]);

  const listStyle = { minWidth: minimumCycleWidth };

  const renderTitles = (duplicate = false) => titles.map((title, index) => {
    const rank = index + 1;
    return (
      <li key={title.$id}>
        <button
          type="button"
          aria-label={`View details for trending ${title.media_type === "tv" ? "TV series" : "movie"} ${rank}`}
          aria-haspopup="dialog"
          tabIndex={duplicate ? -1 : undefined}
          className="flex cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          onMouseDown={duplicate ? (event) => event.preventDefault() : undefined}
          onClick={() => setSelectedTitle(title)}
        >
          <span className="trending-rank" aria-hidden="true">{rank}</span>
          <img
            src={title.poster_url ?? fallbackPoster}
            alt=""
            onError={(event) => {
              const poster = event.currentTarget;
              if (poster.getAttribute("src") !== fallbackPoster) poster.src = fallbackPoster;
            }}
          />
        </button>
      </li>
    );
  });

  return (
    <>
      {error ? (
        <section className="trending">
          <p className="text-red-500">
            ⚠️ Тренды недоступны — сервис временно недоступен.
          </p>
        </section>
      ) : (
        <section className="trending relative z-10 w-full overflow-clip mt-0">
          <div className="wrapper !py-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2>Trending Movies &amp; TV Series</h2>
              <TrendingControls period={period} onPeriodChange={onPeriodChange} />
            </div>
          </div>

          {titles.length === 0 ? (
            <div className="wrapper !pt-4">
              <p className="text-gray-100/60 text-sm">
                {period === "daily"
                  ? "No trending titles in the last 24 hours. Try searching for a movie or TV series."
                  : "No trending titles yet. Try searching for a movie or TV series."}
              </p>
            </div>
          ) : (
            <div ref={viewportRef} className="-mt-10 overflow-clip">
              <div className="flex w-max animate-[scroll-ticker_25s_linear_infinite]">
                <ul ref={listRef} style={listStyle}>{renderTitles()}</ul>
                <ul style={listStyle} aria-hidden="true">{renderTitles(true)}</ul>
              </div>
            </div>
          )}
        </section>
      )}

      {selectedTitle && (
        <MovieDetailsModal
          key={getMediaKey({ id: selectedTitle.movie_id, mediaType: selectedTitle.media_type })}
          movie={{ id: selectedTitle.movie_id, mediaType: selectedTitle.media_type, posterUrl: selectedTitle.poster_url }}
          onClose={() => setSelectedTitle(null)}
        />
      )}
    </>
  );
};

export default Trending;
