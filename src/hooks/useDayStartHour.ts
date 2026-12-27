import {resolveDayStartHour} from '@libs/DayBoundary';
import type {DayPreferences} from '@libs/DayBoundary';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import useFeatureFlag from './useFeatureFlag';

/**
 * The hour the day of the owner of `preferences` starts at. For anybody's
 * sessions take the preferences of the person whose sessions they are: a
 * friend's come with their units and colours.
 */
function useDayStartHour(preferences: DayPreferences): DayStartHour {
  return resolveDayStartHour(preferences, useFeatureFlag('DAY_BOUNDARY'));
}

export default useDayStartHour;
