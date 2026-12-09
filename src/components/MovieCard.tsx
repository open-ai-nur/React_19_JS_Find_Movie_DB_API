import { useState } from "react"
import type { Movie } from "../types"
import MovieDetailsModal from "./MovieDetailsModal"
import FavoriteButton from "./FavoriteButton"
import VoteCount from "./VoteCount"

interface MovieCardProps {
  movie: Movie;
}

const MovieCard = ({ movie }: MovieCardProps) => {

  const { title, vote_average, vote_count, poster_path, release_date, original_language } = movie;

  const [detailsOpen, setDetailsOpen] = useState(false);

  return (
    <li>
      <div
        className="movie-card group cursor-pointer"
        onClick={() => setDetailsOpen(true)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            setDetailsOpen(true);
          }
        }}
      >
        <img
          src={poster_path ? `https://image.tmdb.org/t/p/w500${poster_path}` : `${import.meta.env.BASE_URL}No-Poster.png`}
          alt={title}
        />
        <FavoriteButton movie={movie} />
        <div className="movie-overlay"></div>
        <div className="mt-4">
          <h3>{title}</h3>
          {movie.mediaType === "tv" && <p className="mt-1 text-xs font-medium text-light-200">TV Series</p>}
          <div className="content">
            <div className="rating">
              <img src={`${import.meta.env.BASE_URL}star-img.svg`} alt="Star icon" />
              <p>{vote_average ? vote_average.toFixed(2) : 'N/A'}</p>
              <VoteCount count={vote_count} />
            </div>
            <span>•</span>
            <p className="lang">{original_language}</p>
            <span>•</span>
            <p className="year">{release_date ? release_date.split('-')[0] : 'N/A'}</p>
          </div>
        </div>
      </div>

      {detailsOpen && (
        <MovieDetailsModal movie={movie} onClose={() => setDetailsOpen(false)} />
      )}
    </li>
  )
}

export default MovieCard
