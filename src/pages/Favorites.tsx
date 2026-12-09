import { useMovieContext } from "../contexts/MovieContext";
import MovieCard from "../components/MovieCard";
import { getMediaKey } from "../types";

function Favorites() {
  const { favorites } = useMovieContext();

  if (favorites.length > 0) {
    return (
      <div>
        <div className="pattern"></div>
        <div className="wrapper">
          <div className="all-movies favorites">
            <h2 className="mt-9">Your Favorites</h2>
            <ul>
              {favorites.map((movie) => <MovieCard key={getMediaKey(movie)} movie={movie} />)}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="pattern"></div>
      <div className="wrapper">
        <div className="all-movies favorites-empty">
          <h2>No favorites yet</h2>
          <p>Movies and TV series you add to favorites will appear here.</p>
        </div>
      </div>
    </div>
  );
}

export default Favorites;
