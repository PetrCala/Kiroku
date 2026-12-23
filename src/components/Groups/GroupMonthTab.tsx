import React from 'react';
import type {ReactNode} from 'react';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupMonthRow} from '@libs/GroupUtils';
import GroupDrinks from './GroupDrinks';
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

  /** What the tab ends with once the rows are there: the way out of it */
  footer: ReactNode;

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
  footer,
  testID,
}: GroupMonthTabProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const renderRows = () => {
    if (!rows) {
      return <GroupMonthSkeleton rowCount={expectedRowCount} />;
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
      {rows ? footer : null}
    </ScrollView>
  );
}

GroupMonthTab.displayName = 'GroupMonthTab';

export default GroupMonthTab;
