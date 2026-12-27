import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import {resolvePalette} from '@libs/SessionColorPalettes';
import type {Preferences, SessionColorPalette} from '@src/types/onyx';

/** What `useResolvedPalette` answers, where the viewer's preferences are known. */
function getResolvedPalette(
  viewedUserPreferences: Preferences | undefined,
  ownPreferences: Preferences | undefined,
): SessionColorPalette {
  const useOwn = ownPreferences?.use_own_palette_for_others === true;
  const source = useOwn
    ? ownPreferences?.session_color_palette
    : viewedUserPreferences?.session_color_palette;
  return resolvePalette(source);
}

/**
 * Resolves which session color palette to render with for a given user's data.
 *
 * Default: the viewed user's own palette is used (preserving the per-user
 * palette preview). When the current viewer has enabled
 * `use_own_palette_for_others`, their own palette overrides the viewed user's
 * so that the app's color treatment stays consistent.
 *
 * Pass `undefined` when rendering data that has no clear owner — the resolver
 * falls back to the default palette via `resolvePalette`.
 */
function useResolvedPalette(
  viewedUserPreferences: Preferences | undefined,
): SessionColorPalette {
  return getResolvedPalette(viewedUserPreferences, useCurrentUserPreferences());
}

export default useResolvedPalette;
export {getResolvedPalette};
