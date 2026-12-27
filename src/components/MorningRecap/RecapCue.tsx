import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {DrinkKey} from '@src/types/onyx';
import RecapClock from './RecapClock';
import type {RecapDensity} from './recapDensity';
import RecapDrinkIcon from './RecapDrinkIcon';
import RecapHeading from './RecapHeading';
import {RecapOpeningClock, RecapOpeningCount} from './RecapOpeningClock';
import RecapOpeningPart from './RecapOpeningPart';
import type {RecapOpeningDrive} from './RecapOpeningPart';

const ICON_SIZE = 26;

/** The icons of a group of several types, side by side */
const SMALL_ICON_SIZE = 22;

type RecapCueProps = {
  /** The types drunk at that moment, each once */
  drinkKeys: DrinkKey[];

  /** "19:35" */
  time: string;

  /** "Your first beer" */
  label: string;

  /** "5 drinks logged" */
  line: string;

  /** The night is playing: the clock ticks, and the heading leaves the focus alone */
  isPlaying: boolean;

  /** Whether the heading takes the focus when it appears */
  shouldTakeFocus: boolean;

  density: RecapDensity;

  /**
   * While the recap opens: the clock runs back to `time`, and `line` counts up
   * through `countTexts`, on the UI thread. Left out once it has landed.
   */
  opening?: {drive: RecapOpeningDrive; countTexts: string[]};
};

/** One moment of the night: what was drunk, when, and where in the night it is. */
function RecapCue({
  drinkKeys,
  time,
  label,
  line,
  isPlaying,
  shouldTakeFocus,
  density: {isNarrow, isShort},
  opening,
}: RecapCueProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const drive = opening?.drive;

  return (
    <View style={styles.recapCue} testID="recap-cue">
      <RecapOpeningPart part="landingRise" drive={drive}>
        <View
          style={[styles.recapCueDisc, isShort && styles.recapCueDiscShort]}>
          {drinkKeys.map(drinkKey => (
            <RecapDrinkIcon
              key={drinkKey}
              drinkKey={drinkKey}
              size={drinkKeys.length > 1 ? SMALL_ICON_SIZE : ICON_SIZE}
              fill={theme.text}
            />
          ))}
        </View>
      </RecapOpeningPart>
      {drive ? (
        <RecapOpeningClock drive={drive} isNarrow={isNarrow} />
      ) : (
        <RecapClock time={time} isNarrow={isNarrow} isTicking={isPlaying} />
      )}
      {/* It only fades: rising, it would cross the count under it. */}
      <RecapOpeningPart part="landing" drive={drive}>
        <RecapHeading
          accessibilityLabel={`${label}, ${time}`}
          shouldTakeFocus={isPlaying ? false : shouldTakeFocus}
          style={styles.recapCueLabel}
          testID="recap-cue-label">
          {label}
        </RecapHeading>
      </RecapOpeningPart>
      {opening ? (
        <RecapOpeningCount drive={opening.drive} texts={opening.countTexts} />
      ) : (
        <Text style={[styles.recapNote, styles.recapCueLine]}>{line}</Text>
      )}
    </View>
  );
}

RecapCue.displayName = 'RecapCue';

export default RecapCue;
export type {RecapCueProps};
