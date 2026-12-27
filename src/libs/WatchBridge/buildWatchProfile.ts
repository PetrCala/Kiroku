import {resolveAutoCloseHours} from '@libs/AutoClose';
import {buildDrinkProfile, rankDistribution} from '@libs/DrinkRanking';
import {getLatestServings} from '@libs/ServingHistory';
import {resolvePalette} from '@libs/SessionColorPalettes';
import {getDefaultSessionVisibility} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import type {
  Config,
  DrinkingSessionId,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {WatchProfile} from './types';

type WatchProfileSources = {
  userID: UserID;

  /** Undefined until they are here, which is not the same as the defaults */
  preferences: Preferences | undefined;

  /** The user's own sessions */
  sessions: DrinkingSessionList | undefined;

  /** Left out of the servings: the watch has this session's drinks itself */
  ongoingSessionId: DrinkingSessionId | undefined;

  locale: Locale | undefined;

  /** What holds for a user who has no hours of their own */
  autoCloseDefaultHours: Config['auto_close_default_hours'];

  /** The hour that counts for the user, midnight while the feature is off */
  dayStartHour: DayStartHour;
};

/**
 * Put together what the watch's screens need to know about the user, by the
 * same functions the session screen uses, so that both devices offer the same
 * drink in the same serving. Nothing in it depends on the current time: the
 * same sources give the same profile, and the bridge sends it only on a change.
 */
function buildWatchProfile({
  userID,
  preferences,
  sessions,
  ongoingSessionId,
  locale,
  autoCloseDefaultHours,
  dayStartHour,
}: WatchProfileSources): WatchProfile {
  const {by_bucket: byBucket} = buildDrinkProfile(sessions);
  const latestServings = getLatestServings(sessions, userID, ongoingSessionId);
  const servings: WatchProfile['servings'] = {};
  Object.values(CONST.DRINKS.KEYS).forEach(drinkKey => {
    const serving = latestServings[drinkKey];
    if (serving) {
      servings[drinkKey] = {volume_ml: serving.ml, abv: serving.abv};
    }
  });

  // Without the preferences nobody knows whether the default holds.
  const autoCloseHours =
    preferences &&
    resolveAutoCloseHours(
      preferences.auto_close_sessions_after_hours,
      autoCloseDefaultHours,
    );

  return {
    ...(preferences?.drinks_to_units && {units: preferences.drinks_to_units}),
    orders: {
      day: rankDistribution(byBucket.day),
      evening: rankDistribution(byBucket.evening),
      night: rankDistribution(byBucket.night),
      late: rankDistribution(byBucket.late),
    },
    servings,
    palette: resolvePalette(preferences?.session_color_palette),
    ...(preferences?.units_to_colors && {
      unitsToColors: preferences.units_to_colors,
    }),
    locale: locale ?? CONST.LOCALES.DEFAULT,
    ...(preferences?.default_session_visibility && {
      visibility: getDefaultSessionVisibility(preferences),
    }),
    ...(autoCloseHours !== undefined && {autoCloseHours}),
    ...(dayStartHour !== CONST.DAY_BOUNDARY.MIDNIGHT && {dayStartHour}),
  };
}

export default buildWatchProfile;
export type {WatchProfileSources};
