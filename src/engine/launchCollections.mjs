import {winterPicks} from '../../supabase/functions/_shared/commonMoments.mjs';
import {winterTitle} from './seasonalTitle.mjs';
/** Public Romantiverse Bingo launch scope. Horror remains archived for a separate game. */
export const LAUNCH_THEMES = Object.freeze(['Romance', 'Spring', 'Summer', 'Fall', 'Winter', 'Christmas']);
export const LAUNCH_SEASONAL_THEMES = Object.freeze(['Spring', 'Summer', 'Fall', 'Winter', 'Christmas']);
export const themeLabel = theme => theme === 'Romance' ? 'No Season' : theme;
export function resolveCardTheme(movie, choice='Auto') {
  if (LAUNCH_THEMES.includes(choice)) return choice;
  // Direct play may receive the poster feed before the full catalog.
  if (winterPicks(movie?.title, movie?.release_year)) return 'Winter';
  const season = movie?.season;
  if (LAUNCH_THEMES.includes(season)) return season;
  const seasonUnknown = !season || season === 'Unspecified';
  if (seasonUnknown && /\bchristmas\b/i.test(movie?.title || '')) return 'Christmas';
  if (seasonUnknown && winterTitle(movie?.title)) return 'Winter';
  return 'Romance';
}

/** Only explicit catalog classifications are excluded; never infer genre from a title. */
export function isLaunchMovie(movie) {
  if (!movie || typeof movie !== 'object') return false;
  return ![movie.season, movie.movie_collection, movie.collection]
    .some(value => String(value || '').trim().toLowerCase() === 'horror');
}
