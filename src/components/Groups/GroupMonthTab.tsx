import React from 'react';
import {ActivityIndicator, View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupMonthRow} from '@libs/GroupUtils';
import CONST from '@src/CONST';
import GroupDrinks from './GroupDrinks';
import GroupMonthHeading from './GroupMonthHeading';
import GroupMonthPerson from './GroupMonthPerson';
import GroupMonthSkeleton from './GroupMonthSkeleton';
import GroupNotice from './GroupNotice';

type GroupMonthTabProps = {
  /** Everybody's row, the user first. Nothing while they load */
  rows: GroupMonthRow[] | undefined;

  /** How many rows are likely to come */
  expectedRowCount: number;

  /** Whether none of the month's days are over yet, which is so on the 1st */
  hasNoDaysYet: boolean;

  isOffline: boolean;

  /** Stop comparing. The screen does it, since it closes after that */
  onStop: () => void;
  isStopping: boolean;

  /** Why stopping didn't work, if it didn't */
  stopError: string | undefined;

  testID: string;
};

/**
 * One month of a group (docs/groups.md, 9.4): what the crew drinks, everybody's
 * row, what the numbers leave out, and at the end the way out of it.
 */
function GroupMonthTab({
  rows,
  expectedRowCount,
  hasNoDaysYet,
  isOffline,
  onStop,
  isStopping,
  stopError,
  testID,
}: GroupMonthTabProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const renderRows = () => {
    if (!rows) {
      return (
        <>
          <GroupMonthHeading hasCounts />
          <GroupMonthSkeleton rowCount={expectedRowCount} />
        </>
      );
    }
    if (hasNoDaysYet) {
      return (
        <GroupNotice
          text={translate('groups.month.noDaysYet')}
          testID="group-month-no-days"
        />
      );
    }
    return (
      <>
        <GroupDrinks rows={rows} />
        <GroupMonthHeading
          hasCounts={rows.some(row => row.freeDays !== undefined)}
        />
        {rows.map(row => (
          <GroupMonthPerson key={row.userID} row={row} />
        ))}
        {rows.length < 2 ? (
          <Text
            style={[styles.mutedTextLabel, styles.ph4, styles.pb2]}
            testID="group-month-only-you">
            {translate('groups.month.onlyYou')}
          </Text>
        ) : null}
        <Text
          style={[styles.mutedTextLabel, styles.ph4, styles.pt2]}
          testID="group-month-note">
          {translate('groups.month.note')}
        </Text>
      </>
    );
  };

  return (
    <ScrollView
      style={styles.flex1}
      contentContainerStyle={[styles.pt2, styles.pb5]}
      testID={testID}>
      {renderRows()}
      {!!rows && (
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
          <PressableWithFeedback
            accessibilityLabel={translate('groups.month.stop')}
            accessibilityRole={CONST.ROLE.BUTTON}
            accessibilityState={{busy: isStopping}}
            disabled={isOffline || isStopping}
            disabledStyle={styles.opacitySemiTransparent}
            onPress={onStop}
            style={styles.groupStopLink}
            testID="group-month-stop">
            {isStopping ? (
              <ActivityIndicator size="small" color={theme.spinner} />
            ) : (
              <Text
                style={[
                  styles.textLabel,
                  styles.textStrong,
                  styles.groupQuietText,
                ]}>
                {translate('groups.month.stop')}
              </Text>
            )}
          </PressableWithFeedback>
        </View>
      )}
    </ScrollView>
  );
}

GroupMonthTab.displayName = 'GroupMonthTab';

export default GroupMonthTab;
