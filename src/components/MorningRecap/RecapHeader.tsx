import React, {useEffect, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import RecapHeaderBar from './RecapHeaderBar';
import RecapOpeningPart from './RecapOpeningPart';
import type {RecapOpeningDrive} from './RecapOpeningPart';

/** The new end holds the accent, then fades back to the text's colour. */
const FLASH_HOLD_MS = 175;
const FLASH_FADE_MS = 525;

type RecapHeaderProps = {
  /** Above the title, in small capitals: "Last night" */
  kicker: string;

  /** The session's name */
  title: string;

  /** Under the title: "Fri 25 Dec · from 19:35 · still running" */
  line: string;

  /** The night's end, after `line`. It lights up when it changes. */
  end?: string;

  /** Left out where there's nothing to go back to. The button then isn't there. */
  onBack?: () => void;

  onClose: () => void;

  /**
   * While the recap opens: "This morning" and today's date stand in the
   * title's place, and give way to the night. Left out once it has landed.
   */
  opening?: {drive: RecapOpeningDrive; title: string; date: string};
};

function EndFlash({end}: {end: string}) {
  const styles = useThemeStyles();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(
      withDelay(FLASH_HOLD_MS, withTiming(0, {duration: FLASH_FADE_MS})),
    );
  }, [opacity]);
  const style = useAnimatedStyle(() => ({opacity: opacity.get()}));

  return (
    <Animated.View
      aria-hidden
      style={[StyleSheet.absoluteFill, styles.pointerEventsNone, style]}>
      <Text
        style={[
          styles.recapNote,
          styles.recapNoteStrong,
          styles.recapHeaderEndFlash,
        ]}>
        {end}
      </Text>
    </Animated.View>
  );
}

function HeaderEnd({end}: {end: string}) {
  const styles = useThemeStyles();
  const [shown, setShown] = useState({end, changeCount: 0});
  if (shown.end !== end) {
    setShown({end, changeCount: shown.changeCount + 1});
  }

  return (
    <View>
      <Text style={[styles.recapNote, styles.recapNoteStrong]}>{end}</Text>
      {shown.changeCount > 0 && (
        <EndFlash key={shown.changeCount} end={shown.end} />
      )}
    </View>
  );
}

/** The top of the recap: whose night it is, when it was, and the ways out. */
function RecapHeader({
  kicker,
  title,
  line,
  end,
  onBack,
  onClose,
  opening,
}: RecapHeaderProps) {
  const styles = useThemeStyles();
  const drive = opening?.drive;

  return (
    <View>
      <RecapHeaderBar
        kicker={kicker}
        onBack={onBack}
        onClose={onClose}
        drive={drive}
      />
      <View>
        <RecapOpeningPart part="night" drive={drive}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={styles.recapHeaderTitle}
            testID="recap-title">
            {title}
          </Text>
          <View
            accessible
            accessibilityLabel={end ? `${line} ${end}` : line}
            style={styles.recapHeaderLine}
            testID="recap-line-of-text">
            <Text style={styles.recapNote}>{line}</Text>
            {!!end && <HeaderEnd end={end} />}
          </View>
        </RecapOpeningPart>
        {!!opening && (
          <RecapOpeningPart
            part="morning"
            drive={drive}
            style={[StyleSheet.absoluteFill, styles.pointerEventsNone]}>
            <Text numberOfLines={1} style={styles.recapHeaderTitle}>
              {opening.title}
            </Text>
            <View style={styles.recapHeaderLine}>
              <Text style={styles.recapNote}>{opening.date}</Text>
            </View>
          </RecapOpeningPart>
        )}
      </View>
    </View>
  );
}

RecapHeader.displayName = 'RecapHeader';

export default RecapHeader;
export type {RecapHeaderProps};
