// ========== TMDB types ==========

export type MediaType = "movie" | "tv";

export interface MediaIdentity {
  id: number;
  mediaType?: MediaType;
}

export const getMediaKey = ({ id, mediaType = "movie" }: MediaIdentity) => `${mediaType}:${id}`;

export interface Movie extends MediaIdentity {
  title: string;
  original_title?: string;
  poster_path: string | null;
  vote_average: number;
  vote_count?: number;
  release_date: string;
  original_language: string;
  overview?: string;
}

interface MediaDetailFields {
  id: number;
  title: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number;
  vote_count?: number;
  release_date: string;
  genres: Genre[];
  overview: string | null;
  tagline: string | null;
  original_language: string;
  production_companies: ProductionCompany[];
}

export interface MovieDetails extends MediaDetailFields {
  runtime: number;
  budget: number;
  revenue: number;
}

export interface SeriesDetails extends MediaDetailFields {
  mediaType: "tv";
  number_of_seasons: number;
  number_of_episodes: number;
  status: string;
}

export type MediaDetails = (MovieDetails & { mediaType: "movie" }) | SeriesDetails;

export interface Genre {
  id: number;
  name: string;
}

export interface ProductionCompany {
  id: number;
  name: string;
}

export interface TMDBResponse<T = Movie> {
  results: T[];
  total_pages: number;
  total_results: number;
  page: number;
}

// ========== Appwrite types ==========

export interface TrendingTitle {
  $id: string;
  count: number;
  movie_id: number;
  media_type: MediaType;
  poster_url: string | null;
}

// ========== Sort options ==========

export type SortOption = 'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc';

// ========== Trending period ==========

export type TrendingPeriod = 'all' | 'daily';

// ========== Context types ==========

export interface MovieContextValue {
  favorites: Movie[];
  addToFavorites: (movie: Movie) => void;
  removeFromFavorites: (media: MediaIdentity) => void;
  isFavorite: (media: MediaIdentity) => boolean;
}
