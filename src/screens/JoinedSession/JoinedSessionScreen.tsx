import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import {useUserData} from '@components/OnyxProvider';
import ScreenWrapper from '@components/ScreenWrapper';
import getFeedPerson from '@components/SessionFeed/getFeedPerson';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useDayStartHour from '@hooks/useDayStartHour';
import useJoinedPage from '@hooks/useJoinedPage';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useToday from '@hooks/useToday';
import formatSessionDay from '@libs/formatSessionDay';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import JoinedSessionPage from './JoinedSessionPage';
import JoinedSessionStatus from './JoinedSessionStatus';

type JoinedSessionScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.JOINED
>;

/**
 * The page behind a joint entry in the feed (docs/joined-sessions.md, 8.2),
 * titled with a day: the user's own session's if they were in it, otherwise that
 * of whoever started first.
 */
function JoinedSessionScreen({route}: JoinedSessionScreenProps) {
  const {translate, preferredLocale} = useLocalize();
  const today = useToday();
  const isEnabled = useJoinedSessionsEnabled();
  const {joinedId: joinedID} = route.params;
  const state = useJoinedPage(joinedID);
  const {status, refresh} = state;
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const firstPart = status === 'ready' ? state.parts.at(0) : undefined;
  const dayStartHour = useDayStartHour(
    firstPart &&
      getFeedPerson(firstPart, userDataList, ownPreferences).preferences,
  );
  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  return (
    <ScreenWrapper testID={JoinedSessionScreen.displayName}>
      <HeaderWithBackButton
        title={
          firstPart
            ? formatSessionDay(
                firstPart.session,
                dayStartHour,
                today,
                translate,
                preferredLocale,
              )
            : translate('joinedSessionPage.title')
        }
        onBackButtonPress={() => Navigation.goBack(ROUTES.HOME)}
      />
      {status === 'ready' ? (
        <JoinedSessionPage joinedID={joinedID} state={state} />
      ) : (
        <JoinedSessionStatus status={status} refresh={refresh} />
      )}
    </ScreenWrapper>
  );
}

JoinedSessionScreen.displayName = 'JoinedSessionScreen';

export default JoinedSessionScreen;
