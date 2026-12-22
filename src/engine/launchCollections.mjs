/** Public Romantiverse Bingo launch scope. Horror remains archived for a separate game. */
export const LAUNCH_THEMES = Object.freeze(['Romance', 'Spring', 'Summer', 'Fall', 'Christmas']);
export const LAUNCH_SEASONAL_THEMES = Object.freeze(['Spring', 'Summer', 'Fall', 'Christmas']);
export const themeLabel = theme => theme === 'Romance' ? 'No Season' : theme;
// Lifetime's 2018 holiday film can also arrive from a title-only search.
export function movieSeason(movie) {
  const title = String(movie?.title || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (title === 'a very nutty christmas' && (movie.release_year == null || Number(movie.release_year) === 2018)) return 'Christmas';
  return movie?.season;
}
export function resolveCardTheme(movie, choice='Auto') {
  if (LAUNCH_THEMES.includes(choice)) return choice;
  const season = movieSeason(movie);
  return LAUNCH_THEMES.includes(season) ? season : 'Romance';
}

/** Only explicit catalog classifications are excluded; never infer genre from a title. */
export function isLaunchMovie(movie) {
  if (!movie || typeof movie !== 'object') return false;
  return ![movie.season, movie.movie_collection, movie.collection]
    .some(value => String(value || '').trim().toLowerCase() === 'horror');
}
