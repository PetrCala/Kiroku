import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import GroupQuietLink from './GroupQuietLink';

type GroupStopComparingProps = {
  isOffline: boolean;

  /** Stop comparing. The screen does it, since it closes after that */
  onStop: () => void;
  isStopping: boolean;

  /** Why stopping didn't work, if it didn't */
  stopError: string | undefined;

  /** Another quiet line over it, close to it */
  children?: ReactNode;
};

/**
 * The way out of the comparison, a quiet line at the end of the month's screen
 * (docs/groups.md, 6.3) and of the statistics.
 */
function GroupStopComparing({
  isOffline,
  onStop,
  isStopping,
  stopError,
  children,
}: GroupStopComparingProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View style={styles.pt4}>
      {!!stopError && (
        <Text
          accessibilityLiveRegion="polite"
          style={[
            styles.textLabel,
            styles.textDanger,
            styles.textAlignCenter,
            styles.ph4,
          ]}
          testID="group-month-stop-error">
          {stopError}
        </Text>
      )}
      {children}
      <GroupQuietLink
        text={translate('groups.month.stop')}
        onPress={onStop}
        isDisabled={isOffline}
        isBusy={isStopping}
        testID="group-month-stop"
      />
    </View>
  );
}

GroupStopComparing.displayName = 'GroupStopComparing';

export default GroupStopComparing;
