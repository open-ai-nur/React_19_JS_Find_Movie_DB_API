import { useState, useEffect, useRef } from "react"
import type { Genre, MediaDetails, MediaIdentity, Movie, ProductionCompany } from "../types"
import { fetchMovieDetails } from "../services/tmdb-api"
import FavoriteButton from "./FavoriteButton"
import CloseButton from "./CloseButton"
import Spinner from "./Spinner"
import VoteCount from "./VoteCount"

// Hoisted Intl formatters — создаются один раз на уровне модуля
const languageFormatter = new Intl.DisplayNames(["en"], { type: "language" });
const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const formatCurrency = (amount: number | undefined): string => {
  if (!amount || amount === 0) return "N/A";
  return currencyFormatter.format(amount);
};

type MovieDetailsSource = Movie | (MediaIdentity & { posterUrl: string | null });

interface MovieDetailsModalProps {
  movie: MovieDetailsSource;
  onClose: () => void;
}

interface MovieDetailsContentProps extends MovieDetailsModalProps {
  details: MediaDetails | null;
  detailsLoading: boolean;
  detailsError: string | null;
}

const MovieDetailsContent = ({ movie, details, detailsLoading, detailsError, onClose }: MovieDetailsContentProps) => {
  const [imgNatural, setImgNatural] = useState<{ w: number; h: number } | null>(null);

  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== "undefined" && window.innerHeight > window.innerWidth
  );

  useEffect(() => {
    const onResize = () => setIsPortrait(window.innerHeight > window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // ========== LOADING STATE ==========
  if (detailsLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
        <div className="bg-dark-100 p-8 rounded-2xl border border-white/10" onClick={(e) => e.stopPropagation()}>
          <Spinner />
        </div>
      </div>
    );
  }

  const catalogMovie = "title" in movie ? movie : null;
  const previewPoster = "posterUrl" in movie
    ? movie.posterUrl
    : movie.poster_path && `https://image.tmdb.org/t/p/w500${movie.poster_path}`;
  const detailsLabel = movie.mediaType === "tv" ? "TV series details" : "Movie details";

  // ========== ERROR / NO DATA STATE — show available preview data ==========
  if (detailsError || !details) {
    const fallbackPoster = previewPoster || `${import.meta.env.BASE_URL}No-Poster.png`;
    const fallbackYear = catalogMovie?.release_date ? catalogMovie.release_date.split("-")[0] : "N/A";
    const fallbackRating = catalogMovie?.vote_average ? catalogMovie.vote_average.toFixed(1) : "N/A";
    const fallbackLang = catalogMovie?.original_language
      ? languageFormatter.of(catalogMovie.original_language)
      : "N/A";

    return (
      <div className="fixed inset-0 flex items-center justify-center sm:pt-6 p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
        <div className="relative w-full max-w-md p-8 rounded-2xl bg-dark-100 border border-white/10 shadow-2xl text-center" onClick={(e) => e.stopPropagation()}>
          <CloseButton onClick={onClose} />

          <div className="flex flex-col items-center gap-4">
            <img src={fallbackPoster} alt={catalogMovie?.title || "Poster"} className="w-32 h-48 rounded-xl object-cover shadow-lg border border-white/10" />
            <h3 className="text-white font-bold text-xl">{catalogMovie?.title ?? detailsLabel}</h3>
            {detailsError && (
              <p className="text-red-400 text-xs bg-red-400/10 px-3 py-1 rounded-full">{detailsError}</p>
            )}
            <p className="text-gray-100/60 text-sm">{detailsLabel} from TMDB are temporarily unavailable.</p>

            <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-gray-100 mt-1">
              <div className="flex items-center gap-1">
                <img src={`${import.meta.env.BASE_URL}star-img.svg`} alt="Star" className="size-4" />
                <span className="font-bold text-white">{fallbackRating}</span>
                <VoteCount count={catalogMovie?.vote_count} />
              </div>
              <span>•</span>
              <span>{fallbackYear}</span>
              <span>•</span>
              <span className="capitalize">{fallbackLang}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ========== FULL DETAILS ==========
  const {
    id,
    title,
    poster_path,
    backdrop_path,
    vote_average,
    vote_count,
    release_date,
    genres,
    overview,
    tagline,
    original_language,
    mediaType,
    production_companies,
  } = details;

  const modalBgUrl = backdrop_path
    ? `https://image.tmdb.org/t/p/w1280${backdrop_path}`
    : previewPoster || (poster_path && `https://image.tmdb.org/t/p/w500${poster_path}`);
  const voteCount = vote_count ?? catalogMovie?.vote_count;
  const favoriteMovie: Movie = {
    ...(catalogMovie ?? {
      id,
      mediaType,
      title,
      poster_path,
      vote_average,
      release_date,
      original_language,
      overview: overview ?? undefined,
    }),
    vote_count: voteCount,
  };

  const year = release_date ? release_date.split("-")[0] : "N/A";
  const rating = vote_average ? vote_average.toFixed(1) : "N/A";
  const runtime = details.mediaType === "movie" ? details.runtime : 0;
  const metadata = details.mediaType === "tv"
    ? [
      { label: "Seasons", value: details.number_of_seasons },
      { label: "Episodes", value: details.number_of_episodes },
      { label: "Status", value: details.status || "N/A" },
    ]
    : [
      { label: "Budget", value: formatCurrency(details.budget) },
      { label: "Revenue", value: formatCurrency(details.revenue) },
    ];
  const langName = original_language
    ? languageFormatter.of(original_language)
    : "N/A";

  const aspectRatio = imgNatural ? imgNatural.w / imgNatural.h : 16 / 9;
  const isImagePortrait = imgNatural ? imgNatural.h > imgNatural.w : false;

  // Вычисляем размеры модалки
  const modalStyle: React.CSSProperties = {};
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;

  if (isPortrait) {
    // Мобильные / планшеты: высота 70vh, ширина = ширина экрана минус margin
    modalStyle.height = "70vh";
    modalStyle.maxWidth = "calc(100vw - 1.5rem)";
  } else {
    // Десктоп:
    const maxW = Math.min(vw * 0.9, 1200);
    const maxH = vh * 0.85;

    if (isImagePortrait) {
      // Картинка вертикальная (например 9x16) → лимитируем по высоте, ширину вычисляем
      const h = maxH;
      const w = h * aspectRatio; // aspectRatio < 1, ширина будет меньше
      modalStyle.width = `${w}px`;
      modalStyle.height = `${h}px`;
    } else {
      // Горизонтальная картинка → лимитируем по ширине, высоту вычисляем
      let h = maxW / aspectRatio;
      if (h > maxH) h = maxH;
      modalStyle.width = `${maxW}px`;
      modalStyle.height = `${h}px`;
    }
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center sm:mt-8 p-3 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto" onClick={onClose}>
      <div
        className="relative w-full rounded-2xl overflow-hidden border border-white/10 shadow-2xl"
        style={modalStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Фон во всю высоту модалки */}
        {modalBgUrl && (
          <img
            src={modalBgUrl}
            alt={title}
            className="absolute inset-0 w-full h-full object-cover"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setImgNatural({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
          />
        )}
        {/* Затемнение: градиент от прозрачного сверху до тёмного снизу */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        <CloseButton onClick={onClose} />

        <div className="relative p-5 sm:p-8 flex flex-col h-full overflow-y-auto pt-16 sm:pt-20">
          {/* ===== HERO — контент поверх фона ===== */}
          <div className="relative z-10 flex-1">
            <h2 className="text-3xl sm:text-4xl font-bold text-white leading-tight drop-shadow-lg flex items-center gap-3 flex-wrap">
              <span>{title}</span>
              <FavoriteButton
                movie={favoriteMovie}
                variant="modal"
                className="opacity-100 transition-all duration-200 flex-shrink-0 text-lg"
              />
            </h2>

            {tagline && <p className="text-light-200 italic text-sm drop-shadow mt-1">&ldquo;{tagline}&rdquo;</p>}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/90 mt-3 drop-shadow">
              <div className="flex items-center gap-1">
                <img src={`${import.meta.env.BASE_URL}star-img.svg`} alt="Star" className="size-4" />
                <span className="font-bold text-white">{rating}</span>
                <VoteCount count={voteCount} />
              </div>
              <span aria-hidden="true">•</span>
              <span>{year}</span>
              {mediaType === "tv" && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>TV Series</span>
                </>
              )}
              {runtime > 0 && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>{Math.floor(runtime / 60)}h {runtime % 60}m</span>
                </>
              )}
              <span aria-hidden="true">•</span>
              <span className="capitalize">{langName}</span>
            </div>

            {genres && genres.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {genres.map((genre: Genre) => (
                  <span key={genre.id} className="px-3 py-1 text-xs font-medium rounded-full bg-black/40 text-white border border-white/20 backdrop-blur-sm">
                    {genre.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* ===== Overview — поверх фона с лёгкой тенью ===== */}
          <div className="relative z-10 mt-4">
            {overview && (
              <p className="text-white text-sm leading-relaxed max-w-prose drop-shadow-md">
                {overview}
              </p>
            )}
          </div>

          {/* ===== Статистика — компактные чипы поверх фона ===== */}
          <div className="relative z-10 mt-4 flex flex-wrap gap-3">
            {metadata.map(({ label, value }) => (
              <div key={label} className="rounded-lg bg-black/40 backdrop-blur-sm border border-white/10 px-3 py-2">
                <p className="text-[10px] text-gray-100/60 uppercase tracking-wider">{label}</p>
                <p className="text-white font-semibold text-xs">{value}</p>
              </div>
            ))}
            {production_companies && production_companies.length > 0 && (
              <div className="rounded-lg bg-black/40 backdrop-blur-sm border border-white/10 px-3 py-2">
                <p className="text-[10px] text-gray-100/60 uppercase tracking-wider">Production</p>
                <p className="text-white text-xs">
                  {production_companies.map((c: ProductionCompany) => c.name).join(", ")}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const MovieDetailsModal = ({ movie, onClose }: MovieDetailsModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<{ details: MediaDetails; error?: never } | { details?: never; error: string } | null>(null);
  const { id, mediaType = "movie" } = movie;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchMovieDetails(id, mediaType).then(
      (details) => {
        if (active) setResult({ details });
      },
      (error: unknown) => {
        if (active) setResult({ error: error instanceof Error ? error.message : "An unknown error occurred" });
      },
    );
    return () => { active = false; };
  }, [id, mediaType]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={mediaType === "tv" ? "TV series details" : "Movie details"}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent p-0 text-inherit backdrop:bg-transparent"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <MovieDetailsContent
        movie={movie}
        details={result?.details ?? null}
        detailsLoading={result === null}
        detailsError={result?.error ?? null}
        onClose={onClose}
      />
    </dialog>
  );
};

export default MovieDetailsModal;
