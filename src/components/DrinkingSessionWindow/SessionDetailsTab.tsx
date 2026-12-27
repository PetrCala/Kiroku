import React from 'react';
import {View} from 'react-native';
import MenuItem from '@components/MenuItem';
import ScrollView from '@components/ScrollView';
import SessionPhotoGallery from '@components/SessionPhotoGallery';
import Switch from '@components/Switch';
import Text from '@components/Text';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useSingleExecution from '@hooks/useSingleExecution';
import useThemeStyles from '@hooks/useThemeStyles';
import useWaitForNavigation from '@hooks/useWaitForNavigation';
import DateUtils from '@libs/DateUtils';
import {
  getLocalizedSessionDay,
  getLocalizedSessionStart,
  getSessionTimezone,
} from '@libs/DrinkingSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import {
  isSessionPrivate,
  visibilityFromIsPrivate,
} from '@libs/SessionVisibility';
import * as DS from '@userActions/DrinkingSession';
import type {TranslationPaths} from '@src/languages/types';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

type SessionDetailsTabProps = {
  /** The session's id */
  sessionId: DrinkingSessionId;

  /** The session on screen */
  session: DrinkingSession;

  /** Whether the session's day can be changed (not while it is live) */
  shouldAllowDateChange: boolean;

  /** Whether the session's timezone can be changed (not while it runs) */
  shouldAllowTimezoneChange: boolean;

  /**
   * Whether the session's start and end can be changed. A shared session's
   * times are its host's to change.
   */
  shouldAllowTimesChange?: boolean;

  /**
   * Whether photos can be added and removed here. Not on a shared session,
   * which takes no photo changes yet.
   */
  shouldShowPhotos?: boolean;

  /** Whether the session can be thrown away. A shared session can't. */
  shouldAllowDiscard?: boolean;

  /**
   * Leave a shared session. For the host, who has "End session" in the header
   * where everyone else leaves from.
   */
  onLeavePress?: () => void;

  /** What to say above everything else, when the user is no longer in it */
  notice?: string;

  /** What the destructive row reads: "Discard Session" or "Delete Session" */
  discardLabel: string;

  /** Called when the destructive row is pressed */
  onDiscardPress: () => void;
};

/** A row that opens the screen where one detail is edited. */
type LinkRow = {
  translationKey: TranslationPaths;
  value: string;
  route: Route;
};

/**
 * The session screen's second tab: everything about a session that is not a
 * drink. Its photos, caption, note, day and times, who can see it, whether it
 * ended in a blackout, and the way to throw it away. Photos sit here and never on the
 * first tab, which keeps all its room for logging drinks.
 *
 * These are set once or twice a session at most, while drinks are logged all
 * night, so they get a tab of their own and the first tab keeps to drinks.
 * The name is not here: it is renamed in the header, which shows on both
 * tabs.
 */
function SessionDetailsTab({
  sessionId,
  session,
  shouldAllowDateChange,
  shouldAllowTimezoneChange,
  shouldAllowTimesChange = true,
  shouldShowPhotos = true,
  shouldAllowDiscard = true,
  onLeavePress,
  notice,
  discardLabel,
  onDiscardPress,
}: SessionDetailsTabProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {singleExecution} = useSingleExecution();
  const waitForNavigate = useWaitForNavigation();
  const dayStartHour = useOwnDayStartHour();
  // The photos come from the stored session, never from `session`: that is an
  // editing buffer, and a photo is written to the stored copy alone.
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];
  // The caption is what friends read on the session's card, so it comes with
  // the feed (docs/session-feed.md, 4.3).
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');

  const routeBackToThisScreen: Route = session.ongoing
    ? ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId)
    : ROUTES.DRINKING_SESSION_EDIT.getRoute(sessionId);

  const linkRows: LinkRow[] = [];
  // Right under the photos: the two are what friends see of the night. The
  // note, which they never see, follows.
  if (isFeedEnabled) {
    linkRows.push({
      translationKey: 'liveSessionScreen.caption',
      value: session.caption ?? '',
      route: ROUTES.DRINKING_SESSION_SESSION_CAPTION_SCREEN.getRoute(sessionId),
    });
  }
  linkRows.push({
    translationKey: 'liveSessionScreen.note',
    value: session.note ?? '',
    route: ROUTES.DRINKING_SESSION_SESSION_NOTE_SCREEN.getRoute(sessionId),
  });
  if (shouldAllowDateChange) {
    linkRows.push({
      translationKey: 'common.date',
      value: getLocalizedSessionDay(session, dayStartHour),
      route: ROUTES.DRINKING_SESSION_SESSION_DATE_SCREEN.getRoute(
        sessionId,
        routeBackToThisScreen,
      ),
    });
  }
  if (shouldAllowTimesChange) {
    const startTime = getLocalizedSessionStart(session, dayStartHour);
    linkRows.push({
      translationKey: 'liveSessionScreen.sessionTimes',
      value: session.ongoing
        ? startTime
        : `${startTime} - ${DateUtils.getLocalizedTime(session.end_time, session.timezone)}`,
      route: ROUTES.DRINKING_SESSION_SESSION_TIMES_SCREEN.getRoute(
        sessionId,
        routeBackToThisScreen,
      ),
    });
  }
  if (shouldAllowTimezoneChange) {
    linkRows.push({
      translationKey: 'common.timezone',
      value: getSessionTimezone(session),
      route:
        ROUTES.DRINKING_SESSION_SESSION_TIMEZONE_SCREEN.getRoute(sessionId),
    });
  }

  return (
    <ScrollView
      style={styles.flex1}
      contentContainerStyle={[styles.ph2, styles.pb5]}
      testID="session-details-tab">
      {notice ? (
        <Text
          style={[styles.textSupporting, styles.ph2, styles.pt3]}
          testID="session-membership-notice">
          {notice}
        </Text>
      ) : null}
      {/* Photos lead the tab: they are what friends see of the night. A
          session the server doesn't hold yet (a past session still being
          created) can't take one, so it shows none. */}
      {shouldShowPhotos && storedSession ? (
        <View style={[styles.ph2, styles.pt3, styles.pb3]}>
          <Text style={[styles.sectionTitleSimple, styles.mb3]}>
            {translate('sessionPhotos.title')}
          </Text>
          <SessionPhotoGallery
            sessionId={sessionId}
            photos={storedSession.photos}
          />
        </View>
      ) : null}
      {linkRows.map(row => (
        <MenuItem
          key={row.translationKey}
          wrapperStyle={styles.sectionMenuItem}
          title={translate(row.translationKey)}
          titleStyle={styles.plainSectionTitle}
          description={row.value}
          numberOfLinesDescription={1}
          shouldShowRightIcon
          hoverAndPressStyle={styles.hoveredComponentBG}
          onPress={singleExecution(
            waitForNavigate(() => Navigation.navigate(row.route)),
          )}
          isPaneMenu
        />
      ))}
      {/* Private is one bit in the UI (RFC §4.2): off is `friends`, which
          is also what a session with no visibility means. */}
      <MenuItem
        wrapperStyle={styles.sectionMenuItem}
        title={translate('liveSessionScreen.private')}
        titleStyle={styles.plainSectionTitle}
        description={translate('liveSessionScreen.privateDescription')}
        disabled
        shouldGreyOutWhenDisabled={false}
        isPaneMenu
        shouldShowRightComponent
        rightComponent={
          <Switch
            accessibilityLabel={translate(
              'liveSessionScreen.privateSwitchLabel',
            )}
            isOn={isSessionPrivate(session)}
            onToggle={value =>
              DS.updateSessionVisibility(
                sessionId,
                session,
                visibilityFromIsPrivate(value),
              )
            }
          />
        }
      />
      <MenuItem
        wrapperStyle={styles.sectionMenuItem}
        title={translate('liveSessionScreen.blackout')}
        titleStyle={styles.plainSectionTitle}
        disabled
        shouldGreyOutWhenDisabled={false}
        isPaneMenu
        shouldShowRightComponent
        rightComponent={
          <Switch
            accessibilityLabel={translate(
              'liveSessionScreen.blackoutSwitchLabel',
            )}
            isOn={!!session.blackout}
            onToggle={value => DS.updateBlackout(session, value)}
          />
        }
      />
      {onLeavePress ? (
        <MenuItem
          wrapperStyle={styles.sectionMenuItem}
          title={translate('sharedSessionAdmin.leaveSession')}
          titleStyle={styles.plainSectionTitle}
          hoverAndPressStyle={styles.hoveredComponentBG}
          onPress={onLeavePress}
          isPaneMenu
        />
      ) : null}
      {shouldAllowDiscard ? (
        <MenuItem
          wrapperStyle={styles.sectionMenuItem}
          title={discardLabel}
          titleStyle={[styles.plainSectionTitle, styles.textDanger]}
          hoverAndPressStyle={styles.hoveredComponentBG}
          onPress={onDiscardPress}
          isPaneMenu
        />
      ) : null}
    </ScrollView>
  );
}

SessionDetailsTab.displayName = 'SessionDetailsTab';

export default SessionDetailsTab;
export type {SessionDetailsTabProps};
