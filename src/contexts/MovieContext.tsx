// contexts делает доступным состояние для всего-что что находится в этом контексте.

import { createContext, useState, useContext, useEffect, type ReactNode } from "react";
import { getMediaKey, type MediaIdentity, type Movie, type MovieContextValue } from "../types";

const MovieContext = createContext<MovieContextValue | null>(null);

export const useMovieContext = (): MovieContextValue => {
  const ctx = useContext(MovieContext);
  if (!ctx) throw new Error("useMovieContext must be used within MovieProvider");
  return ctx;
};

// Предоставляет состояние любому вложенному в него компоненту.
export const MovieProvider = ({ children }: { children: ReactNode }) => {
  const [favorites, setFavorites] = useState<Movie[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("favorites:v1") ?? "[]") as unknown;
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem("favorites:v1", JSON.stringify(favorites));
  }, [favorites]);

  const addToFavorites = (movie: Movie) => {
    const key = getMediaKey(movie);
    setFavorites((prev) => prev.some((item) => getMediaKey(item) === key) ? prev : [...prev, movie]);
  };

  const removeFromFavorites = (media: MediaIdentity) => {
    const key = getMediaKey(media);
    setFavorites((prev) => prev.filter((item) => getMediaKey(item) !== key));
  };
  const isFavorite = (media: MediaIdentity) => {
    const key = getMediaKey(media);
    return favorites.some((item) => getMediaKey(item) === key);
  };

  // Определение какие значения value будут передаваться дочерним компонентам
  const value: MovieContextValue = {
    favorites,
    addToFavorites,
    removeFromFavorites,
    isFavorite,
  };

  // <BrowserRouter> <MovieProvider> <App/> <MovieProvider/> <BrowserRouter/>
  return (
    <MovieContext.Provider value={value}>{children}</MovieContext.Provider>
  );
};
