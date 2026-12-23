import React, {useCallback} from 'react';
import PressableWithFeedback from '@components/Pressable/PressableWithFeedback';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStatsContext from '@hooks/useStatsContext';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

/**
 * "Live only" filter chip for the Patterns-tab timing charts (hour-of-day,
 * dow×hour, session duration), shown in that tab's filter toolbar under the
 * Compare button. Filled when `liveOnly` is on (the default): the charts then
 * exclude manually-logged sessions, whose timestamps are synthetic and whose
 * duration is always zero. Tapping it toggles the shared `liveOnly` state, so
 * every timing chart switches together. Alignment is left to the parent.
 */
function SessionTypeToggle() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {appColor, border, text, textReversed} = useTheme();
  const {liveOnly, setLiveOnly} = useStatsContext();

  const toggle = useCallback(() => {
    setLiveOnly(!liveOnly);
  }, [liveOnly, setLiveOnly]);

  return (
    <PressableWithFeedback
      accessibilityLabel={translate(
        'statistics.filters.a11y.sessionTypeToggle',
      )}
      accessibilityRole="button"
      accessibilityState={{selected: liveOnly}}
      onPress={toggle}
      style={[
        styles.filterPill,
        {
          backgroundColor: liveOnly ? appColor : 'transparent',
          borderColor: liveOnly ? appColor : border,
        },
      ]}>
      <Text
        color={liveOnly ? textReversed : text}
        fontSize={variables.filterPillFontSize}>
        {translate('statistics.filters.sessionType.liveOnly')}
      </Text>
    </PressableWithFeedback>
  );
}

SessionTypeToggle.displayName = 'SessionTypeToggle';

export default SessionTypeToggle;
