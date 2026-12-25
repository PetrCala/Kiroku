import {useIsFocused} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import SessionOpRejectionToast from '@components/DrinkingSessionWindow/SessionOpRejectionToast';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import ClaimDrinkRow from '@components/SharedSession/ClaimDrinkRow';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {sumEntryCounts} from '@libs/SessionEntries';
import {getMemberName} from '@libs/SessionRounds';
import {canClaimSharedEntry} from '@libs/SharedSessionRights';
import {getSharedEntries} from '@libs/SharedSessionTimeline';
import withoutHeldDrinks from '@libs/withoutHeldDrinks';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';

type ClaimDrinksScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.CLAIM
>;

/**
 * The drinks of a shared session nobody has claimed yet, for the user to take
 * theirs (RFC §7.4): tick them, and one button claims the lot. It opens from
 * the session, from its summary once it has ended (claims don't expire), and
 * by itself right after joining when there is something to claim.
 *
 * Two people can want the same drink. When someone else's claim lands while the
 * user has it ticked, the row stays and says who has it. When it lands later,
 * the server's refusal says so on the screen the user is on by then
 * (`SessionOpRejectionToast`).
 */
function ClaimDrinksScreen({route}: ClaimDrinksScreenProps) {
  const {sessionId} = route.params;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const isEnabled = useSharedSessionsEnabled();
  const isFocused = useIsFocused();
  const [heldRemoval] = useOnyx(ONYXKEYS.HELD_DRINK_REMOVAL);
  const {sharedSession: storedSharedSession, formerStatus} =
    useSharedSessionAccess(sessionId, undefined);
  useOpenSharedSession(sessionId, !formerStatus);
  const [selectedIds, setSelectedIds] = useState<SessionEntryId[]>([]);
  const [isOverLimit, setIsOverLimit] = useState(false);

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const userID = auth.currentUser?.uid;
  const sharedSession =
    storedSharedSession &&
    withoutHeldDrinks(sessionId, storedSharedSession, heldRemoval);
  const isClaimable = (entry: Parameters<typeof canClaimSharedEntry>[1]) =>
    canClaimSharedEntry(sharedSession, entry, userID);
  // A ticked drink someone else has taken since stays, to say who has it.
  const rows = getSharedEntries(sharedSession).filter(
    entry =>
      isClaimable(entry) ||
      (selectedIds.includes(entry.id) && entry.target_uid !== userID),
  );
  const chosen = rows.filter(
    entry => selectedIds.includes(entry.id) && isClaimable(entry),
  );
  const timezone = getSessionTimezone(sharedSession);
  const nameOf = (memberID: string) =>
    getMemberName(sharedSession, memberID) ??
    translate('sharedSessionLive.drinkOwner.someone');

  const toggle = (entryId: SessionEntryId) => {
    setIsOverLimit(false);
    setSelectedIds(current =>
      current.includes(entryId)
        ? current.filter(id => id !== entryId)
        : [...current, entryId],
    );
  };

  // To the session, also when the screen was opened by its address and has
  // nothing below it but Home.
  const goBack = () => {
    const sessionRoute = sharedSession?.ongoing
      ? ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId)
      : ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId);
    Navigation.goBack(sharedSession && sessionRoute);
  };

  const claim = () => {
    const entryIds = chosen.map(entry => entry.id);
    if (!SharedSessionOps.hasRoomToClaim(sessionId, entryIds)) {
      setIsOverLimit(true);
      return;
    }
    SharedSessionOps.claimEntries(sessionId, entryIds);
    goBack();
  };

  const renderMessage = (message: string, testID: string) => (
    <View
      style={[styles.flex1, styles.justifyContentCenter, styles.p5]}
      testID={testID}>
      <Text style={[styles.textNormal, styles.textAlignCenter]}>{message}</Text>
    </View>
  );

  const renderBody = () => {
    if (formerStatus) {
      return renderMessage(
        translate('sharedSessionAdmin.notInSession'),
        'claim-drinks-former',
      );
    }
    if (!sharedSession?.members) {
      return isOffline ? (
        renderMessage(
          translate('sharedSessionClaims.offline'),
          'claim-drinks-offline',
        )
      ) : (
        <View style={styles.flex1} testID="claim-drinks-loading">
          <FlexibleLoadingIndicator />
        </View>
      );
    }
    if (rows.length === 0) {
      return renderMessage(
        translate('sharedSessionClaims.nothingLeft'),
        'claim-drinks-empty',
      );
    }
    return (
      <ScrollView contentContainerStyle={styles.pb5}>
        <Text style={[styles.textNormal, styles.ph5, styles.pb3]}>
          {translate('sharedSessionClaims.prompt')}
        </Text>
        {rows.map(entry => (
          <ClaimDrinkRow
            key={entry.id}
            entry={entry}
            timezone={timezone}
            isSelected={selectedIds.includes(entry.id)}
            loggedBy={
              entry.author_uid === userID ? undefined : nameOf(entry.author_uid)
            }
            claimedBy={
              isClaimable(entry) ? undefined : nameOf(entry.target_uid)
            }
            onToggle={() => toggle(entry.id)}
          />
        ))}
      </ScrollView>
    );
  };

  const count = sumEntryCounts(chosen);
  return (
    <ScreenWrapper
      testID={ClaimDrinksScreen.displayName}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('sharedSessionOps.claimTitle')}
        onBackButtonPress={goBack}
      />
      <SessionOpRejectionToast
        sessionId={sessionId}
        sharedSession={sharedSession}
        isVisible={isFocused}
      />
      {renderBody()}
      {rows.length > 0 && !formerStatus ? (
        <BottomActionBar>
          <View style={styles.flex1}>
            {isOverLimit ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.textLabelSupporting,
                  styles.textDanger,
                  styles.textAlignCenter,
                  styles.mb3,
                ]}
                testID="claim-drinks-over-limit">
                {translate('sharedSessionClaims.overLimit', {
                  count: CONST.MAX_ALLOWED_UNITS,
                })}
              </Text>
            ) : null}
            <Button
              large
              success
              isDisabled={count === 0}
              text={
                count === 0
                  ? translate('sharedSessionClaims.claim')
                  : translate('sharedSessionClaims.claimCount', {count})
              }
              onPress={claim}
              testID="claim-drinks-confirm"
            />
          </View>
        </BottomActionBar>
      ) : null}
    </ScreenWrapper>
  );
}

ClaimDrinksScreen.displayName = 'ClaimDrinksScreen';

export default ClaimDrinksScreen;
