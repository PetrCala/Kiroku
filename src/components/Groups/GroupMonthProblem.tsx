import React from 'react';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import type {GroupMonthContent} from './getGroupMonthContent';
import GroupNotice from './GroupNotice';

type GroupMonthProblemProps = {
  /** Why there are no rows */
  content: Extract<GroupMonthContent, 'hidden' | 'offline' | 'failed'>;

  /** Read the month again */
  onRetry: () => void;
};

/** Where the rows of a month would be, when there can't be any. */
function GroupMonthProblem({content, onRetry}: GroupMonthProblemProps) {
  const {translate} = useLocalize();
  if (content === 'hidden') {
    return (
      <GroupNotice
        text={translate('groups.month.hiddenFromAll')}
        action={{
          text: translate('groups.month.openPrivacy'),
          onPress: () => Navigation.navigate(ROUTES.SETTINGS_PRIVACY),
          testID: 'group-month-open-privacy',
        }}
        testID="group-month-hidden"
      />
    );
  }
  if (content === 'offline') {
    return (
      <GroupNotice
        text={translate('groups.month.offline')}
        testID="group-month-offline"
      />
    );
  }
  return (
    <GroupNotice
      text={translate('groups.month.failed')}
      action={{
        text: translate('groups.tryAgain'),
        onPress: onRetry,
        testID: 'group-month-retry',
      }}
      testID="group-month-failed"
    />
  );
}

GroupMonthProblem.displayName = 'GroupMonthProblem';

export default GroupMonthProblem;
