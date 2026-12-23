import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import type {GroupState} from '@hooks/useGroup';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';

type GroupUnavailableProps = {
  /** What `useGroup` says about the group: `gone` or `failed`, and why */
  state: Pick<GroupState, 'status' | 'errorKind' | 'refresh'>;

  /** What can be done all the same */
  children?: ReactNode;
};

/**
 * Instead of a group's screen when there's no group to show: it's over or the
 * user is no longer in it (one text for both, docs/groups.md, 4.5), or it didn't
 * load. Offline there's nothing to try, and it loads by itself after that.
 */
function GroupUnavailable({state, children}: GroupUnavailableProps) {
  const {status, errorKind, refresh} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [isRetrying, setIsRetrying] = useState(false);
  const isGone = status === 'gone';
  const isOffline = errorKind === 'offline';

  const getText = (): string => {
    if (isGone) {
      return translate('groups.gone');
    }
    return translate(
      isOffline
        ? 'groups.offlineNoData'
        : getGroupErrorTextPath(errorKind ?? 'unknown'),
    );
  };

  const retry = () => {
    setIsRetrying(true);
    refresh().finally(() => setIsRetrying(false));
  };

  return (
    <View
      style={[styles.fullScreenCenteredContent, styles.ph5]}
      testID={isGone ? 'group-gone' : 'group-failed'}>
      <Text
        accessibilityRole="header"
        style={[styles.textHeadlineH1, styles.textAlignCenter]}>
        {translate(isGone ? 'groups.goneTitle' : 'groups.couldNotLoadTitle')}
      </Text>
      <Text
        style={[
          styles.textNormal,
          styles.textSupporting,
          styles.textAlignCenter,
          styles.mt2,
        ]}>
        {getText()}
      </Text>
      {/* As wide as the widest of them. */}
      <View style={[styles.mt5, styles.gap2]}>
        {!isGone && !isOffline && (
          <Button
            large
            text={translate('groups.tryAgain')}
            onPress={retry}
            isLoading={isRetrying}
            innerStyles={styles.groupPageButton}
            testID="group-retry"
          />
        )}
        {children}
      </View>
    </View>
  );
}

GroupUnavailable.displayName = 'GroupUnavailable';

export default GroupUnavailable;
