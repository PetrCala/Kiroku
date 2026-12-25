import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import Text from '@components/Text';
import useGroup from '@hooks/useGroup';
import type {GroupState} from '@hooks/useGroup';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupPermissions} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import type {TranslationPaths} from '@src/languages/types';
import ROUTES from '@src/ROUTES';
import type {Group, GroupID} from '@src/types/onyx';
import GroupUnavailable from './GroupUnavailable';

/** What `useGroup` says once there is a group to show. */
type LoadedGroupState = GroupState & {group: Group};

type GroupScreenLayoutProps = {
  /** The screen's name, for tests */
  testID: string;

  /** The group the screen is about */
  groupID: GroupID | undefined;

  title: string;

  /** Under the title: which group it is, when the title is the screen's own */
  subtitle?: string;

  /** Shows while the group is on its way, instead of a spinner */
  loading?: ReactNode;

  /** Whether the user may be here at all. Everybody, if it's left out */
  isAllowed?: (permissions: GroupPermissions) => boolean;

  /** What somebody who may not is told */
  deniedText?: TranslationPaths;

  /**
   * The user is leaving the group, deleting it or handing it over. It's gone, or
   * no longer theirs, a moment before the screen is, and meanwhile the screen
   * stays as it was.
   */
  isEnding?: boolean;

  /** Whether the line about being offline is the screen's own to place */
  hasOwnOfflineLine?: boolean;

  /** The screen, once there's a group for it */
  children: (state: LoadedGroupState) => ReactNode;
};

/**
 * What every screen under a group's page has in common: the header, waiting for
 * the group, and saying that it's gone, that it didn't load or that this isn't
 * for the user. With groups off it's the "not found" view.
 */
function GroupScreenLayout({
  testID,
  groupID,
  title,
  subtitle,
  loading,
  isAllowed,
  deniedText = 'groups.error.notAllowed',
  isEnding = false,
  hasOwnOfflineLine = false,
  children,
}: GroupScreenLayoutProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  const state = useGroup(groupID);
  const [lastState, setLastState] = useState<LoadedGroupState>();

  const {status, group} = state;
  if (group && group !== lastState?.group && !isEnding) {
    setLastState({...state, group});
  }

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const renderBody = () => {
    const current = group && status === 'ready' ? {...state, group} : undefined;
    const shown = isEnding ? lastState : current;
    if (shown) {
      if (isAllowed && !isAllowed(shown.permissions)) {
        return (
          <View
            style={[styles.fullScreenCenteredContent, styles.ph5]}
            testID="group-not-allowed">
            <Text style={[styles.textNormal, styles.textAlignCenter]}>
              {translate(deniedText)}
            </Text>
          </View>
        );
      }
      return children(shown);
    }
    if (status === 'loading') {
      return (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={translate('groups.loading')}
          style={[styles.flex1, !loading && styles.justifyContentCenter]}
          testID="group-loading">
          {loading ?? <FlexibleLoadingIndicator />}
        </View>
      );
    }
    return <GroupUnavailable state={state} />;
  };

  return (
    <ScreenWrapper
      testID={testID}
      shouldShowOfflineIndicator={!hasOwnOfflineLine}>
      <HeaderWithBackButton
        title={title}
        subtitle={subtitle}
        // Two lines read as one title next to the arrow, as on the group's page.
        shouldAlignTitleStart={!!subtitle}
        onBackButtonPress={() =>
          Navigation.goBack(
            groupID ? ROUTES.GROUP.getRoute(groupID) : undefined,
          )
        }
      />
      {renderBody()}
    </ScreenWrapper>
  );
}

GroupScreenLayout.displayName = 'GroupScreenLayout';

export default GroupScreenLayout;
export type {LoadedGroupState};
