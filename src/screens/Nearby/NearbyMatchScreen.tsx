import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import JoinSessionHeader from '@components/SharedSession/JoinSessionHeader';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useNearbyFriendsEnabled from '@hooks/useNearbyFriendsEnabled';
import useNearbyMatches from '@hooks/useNearbyMatches';
import type {NearbyFriendMatch} from '@hooks/useNearbyMatches';
import useNetwork from '@hooks/useNetwork';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionToLeave from '@hooks/useSharedSessionToLeave';
import useThemeStyles from '@hooks/useThemeStyles';
import {getNearbyDeclineText, getNearbyTitle} from '@libs/Nearby/texts';
import Navigation from '@libs/Navigation/Navigation';
import type {AuthScreensParamList} from '@libs/Navigation/types';
import {getSharedSessionInviteErrorKey} from '@libs/SessionInviteUtils';
import {isSharedSession} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as Nearby from '@userActions/Nearby';
import * as SharedSession from '@userActions/SharedSession';
import {
  getJoinErrorKind,
  shareWithFriends,
} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type NearbyMatchScreenProps = StackScreenProps<
  AuthScreensParamList,
  typeof SCREENS.NEARBY_MATCH
>;

/** What the user is waiting for, or got, on this screen. */
type Answer = 'answering' | 'dismissing' | 'invited';

type NearbyMatchContentProps = Pick<NearbyMatchScreenProps, 'navigation'> & {
  friendID: UserID;
};

/**
 * A friend who might be nearby, and what the user can do about it: invite them
 * into their own session, ask to join theirs, or let them in once they have
 * asked (docs/nearby-join.md, 3.3 and 3.4). Laid out like the accept screen of
 * a session invite.
 *
 * It lives off the match in memory. Once that is gone (an hour passed, a
 * session ended, it was answered on another screen) it says so.
 */
function NearbyMatchContent({friendID, navigation}: NearbyMatchContentProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {liveSessionID, pickedFriendIDs} = useNearbyFriends();
  const current = useNearbyMatches().find(
    nearby => nearby.friendID === friendID,
  );
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);

  // Answering takes the match away before the screen has said what came of it.
  const [held, setHeld] = useState<NearbyFriendMatch | undefined>(current);
  if (
    current &&
    (current.match !== held?.match || current.isFriend !== held.isFriend)
  ) {
    setHeld(current);
  }
  const [answer, setAnswer] = useState<Answer>();
  // Set at once, so a second tap before the next render sends nothing.
  const isAnsweringRef = useRef(false);
  const [errorKey, setErrorKey] = useState<TranslationPaths>();
  const [namedSessionId, setNamedSessionId] = useState<DrinkingSessionId>();

  const profile = userDataList?.[friendID]?.profile;
  const displayName = (profile?.display_name ?? '').trim() || undefined;
  const nearby = current ?? (answer ? held : undefined);
  const match = nearby?.match;
  useMissingProfiles(nearby?.isFriend && !displayName ? [friendID] : []);
  const isAsk =
    !!match &&
    !match.asked_by_friend &&
    match.action === CONST.NEARBY.MATCH_ACTION.ASK;
  const mayAnswer = !!match && !match.ended && answer !== 'invited';

  // Inviting shares the user's own session. If that one is still solo and they
  // are in another shared one, that one has to be left, as in the invite picker.
  const isOwnSessionShared = isSharedSession(ongoingSession);
  const sessionToLeave = useSharedSessionToLeave({
    exceptSessionId: liveSessionID,
    namedSessionId,
    isNeeded: mayAnswer && !isAsk && !isOwnSessionShared,
  });
  // The people already in it decide whether there is room.
  useOpenSharedSession(liveSessionID, isOwnSessionShared && mayAnswer);

  // False too once another friend's match has been opened over this one.
  const isMountedRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const goBack = () => Navigation.goBack(ROUTES.HOME);

  const start = (next: Answer): boolean => {
    if (isAnsweringRef.current) {
      return false;
    }
    isAnsweringRef.current = true;
    setErrorKey(undefined);
    setAnswer(next);
    return true;
  };
  const settle = (next: Answer | undefined, error?: TranslationPaths) => {
    isAnsweringRef.current = false;
    setAnswer(next);
    setErrorKey(error);
  };

  const invite = () => {
    if (!liveSessionID || !start('answering')) {
      return;
    }
    const leaveSessionId = sessionToLeave?.sessionId;
    shareWithFriends(liveSessionID, [friendID], leaveSessionId)
      .then(outcomes => {
        if (outcomes[friendID] === 'unable') {
          settle(undefined, 'nearbyFriends.screen.cannotInvite');
          return;
        }
        settle('invited');
        Nearby.finishNearbyMatch(friendID);
      })
      .catch((error: unknown) => {
        const currentSessionId = SharedSession.getCurrentSharedSessionId(error);
        if (currentSessionId && currentSessionId !== leaveSessionId) {
          // The line over the button says so now, and the next tap agrees.
          setNamedSessionId(currentSessionId);
          settle(undefined);
          return;
        }
        const kind = getJoinErrorKind(error);
        settle(
          undefined,
          // The picker's text for this one speaks of several invites.
          kind === 'unknown'
            ? 'nearbyFriends.screen.failed'
            : getSharedSessionInviteErrorKey(kind),
        );
      });
  };

  const ask = () => {
    if (!start('answering')) {
      return;
    }
    Nearby.askToJoinNearbyFriend(friendID)
      .then(() => settle(undefined))
      .catch(() => settle(undefined, 'nearbyFriends.screen.failed'));
  };

  const dismiss = () => {
    if (!start('dismissing')) {
      return;
    }
    Nearby.dismissNearbyMatch(friendID)
      .then(() => {
        if (isMountedRef.current && navigation.isFocused()) {
          goBack();
          return;
        }
        // The user has moved on, and going back would close what they look at
        // now. If this screen is still under it, it says that the match is gone.
        settle(undefined);
      })
      .catch(() => settle(undefined, 'nearbyFriends.screen.failed'));
  };

  const stopMatching = () => {
    if (isAnsweringRef.current) {
      return;
    }
    Nearby.turnOffNearbyFriend(friendID);
    goBack();
  };

  const renderMessage = (message: string, testID?: string) => (
    <Text style={[styles.textNormal, styles.textAlignCenter]} testID={testID}>
      {message}
    </Text>
  );

  const renderSmallMessage = (
    message: string,
    testID: string,
    isError = false,
  ) => (
    <Text
      style={[
        styles.textLabelSupporting,
        styles.textAlignCenter,
        styles.mb3,
        isError && styles.textDanger,
      ]}
      testID={testID}>
      {message}
    </Text>
  );

  const renderDone = () => (
    <View style={styles.w100}>
      <Button
        // It takes the place of the button that was just pressed. Without a key
        // React would keep that one, and its hover colour with it.
        key="done"
        large
        text={translate('nearbyFriends.screen.done')}
        onPress={goBack}
        testID="nearby-match-done"
      />
    </View>
  );

  // What scrolls, and the buttons fixed under it.
  const renderContent = (): {body: ReactNode; footer: ReactNode} => {
    if (!match) {
      return {
        body: (
          <View
            style={[styles.w100, styles.alignItemsCenter]}
            testID="nearby-match-gone">
            <Text
              style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
              {translate('nearbyFriends.screen.goneTitle')}
            </Text>
            {renderMessage(translate('nearbyFriends.screen.gone'))}
          </View>
        ),
        footer: renderDone(),
      };
    }

    let body = translate('nearbyFriends.screen.inviteBody');
    if (answer === 'invited') {
      body = translate('nearbyFriends.screen.sent');
    } else if (match.ended) {
      body = translate('nearbyFriends.screen.endedBody');
    } else if (match.asked_by_friend) {
      body = translate('nearbyFriends.screen.letInBody');
    } else if (match.asked_by_me) {
      body = translate('nearbyFriends.screen.asked');
    } else if (isAsk) {
      body = translate('nearbyFriends.screen.askBody');
    }

    const header = (
      <>
        <JoinSessionHeader
          photoUrl={profile?.photo_url}
          isHost={false}
          title={getNearbyTitle(match, displayName, translate)}
          lines={[]}
        />
        {renderMessage(body, 'nearby-match-body')}
      </>
    );

    const isDone =
      answer === 'invited' ||
      (!!match.asked_by_me && !match.asked_by_friend && !match.ended);
    if (isDone) {
      return {
        body: header,
        footer: renderDone(),
      };
    }

    let answerText = displayName
      ? translate('nearbyFriends.screen.invite', {displayName})
      : translate('nearbyFriends.screen.inviteGeneric');
    if (match.asked_by_friend) {
      answerText = displayName
        ? translate('nearbyFriends.screen.letIn', {displayName})
        : translate('nearbyFriends.screen.letInGeneric');
    } else if (isAsk) {
      answerText = translate('nearbyFriends.screen.ask');
    }
    return {
      body: header,
      footer: (
        <View style={styles.w100}>
          {sessionToLeave?.notice ? (
            <Text
              style={[styles.textNormal, styles.textAlignCenter, styles.mb3]}
              testID="nearby-match-leave">
              {sessionToLeave.notice}
            </Text>
          ) : null}
          {isOffline
            ? renderSmallMessage(
                translate('common.thisFeatureRequiresInternet'),
                'nearby-match-offline',
              )
            : null}
          {errorKey && !isOffline
            ? renderSmallMessage(
                translate(errorKey),
                'nearby-match-error',
                true,
              )
            : null}
          {match.ended ? null : (
            <Button
              success
              large
              text={answerText}
              onPress={isAsk ? ask : invite}
              isLoading={answer === 'answering'}
              isDisabled={isOffline || answer === 'dismissing'}
              testID="nearby-match-answer"
            />
          )}
          <Button
            large
            text={getNearbyDeclineText(match, translate)}
            onPress={dismiss}
            isLoading={answer === 'dismissing'}
            isDisabled={isOffline || answer === 'answering'}
            style={match.ended ? undefined : styles.mt1}
            testID="nearby-match-not-now"
          />
          {/* A friend who left and came back is no longer picked. */}
          {nearby?.isFriend && pickedFriendIDs.includes(friendID) ? (
            <Button
              link
              large
              text={
                displayName
                  ? translate('nearbyFriends.screen.stopMatching', {
                      displayName,
                    })
                  : translate('nearbyFriends.screen.stopMatchingGeneric')
              }
              onPress={stopMatching}
              isDisabled={!!answer}
              style={styles.mt1}
              testID="nearby-match-stop"
            />
          ) : null}
        </View>
      ),
    };
  };

  const {body, footer} = renderContent();

  return (
    <JoinSessionLayout
      testID={NearbyMatchScreen.displayName}
      title={translate('nearbyFriends.title')}
      onBack={goBack}
      footer={footer}>
      {body}
    </JoinSessionLayout>
  );
}

/**
 * `nearby/<friendID>`, behind the nearby friends flags: with them off the route
 * shows the not-found view.
 */
function NearbyMatchScreen({route, navigation}: NearbyMatchScreenProps) {
  const isEnabled = useNearbyFriendsEnabled();
  const friendID = route.params?.friendID;
  if (!isEnabled || !friendID) {
    return <NotFoundScreen />;
  }
  return (
    // Keyed on the friend: another one opened over this screen only changes its
    // params, and nothing from the first may carry over.
    <NearbyMatchContent
      key={friendID}
      friendID={friendID}
      navigation={navigation}
    />
  );
}

NearbyMatchScreen.displayName = 'NearbyMatchScreen';

export default NearbyMatchScreen;
