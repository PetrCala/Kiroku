import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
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
 * titled with the day, which is the one of the first session.
 */
function JoinedSessionScreen({route}: JoinedSessionScreenProps) {
  const {translate, preferredLocale} = useLocalize();
  const today = useToday();
  const isEnabled = useJoinedSessionsEnabled();
  const {joinedId: joinedID} = route.params;
  const state = useJoinedPage(joinedID);
  const {status, refresh} = state;
  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const firstPart = status === 'ready' ? state.parts.at(0) : undefined;
  return (
    <ScreenWrapper testID={JoinedSessionScreen.displayName}>
      <HeaderWithBackButton
        title={
          firstPart
            ? formatSessionDay(
                firstPart.session,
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
