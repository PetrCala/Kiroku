import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import {
  getLastDrinkAddedTime,
  convertUnitsToColors,
  findDrinkNameTranslationKey,
} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import formatSessionDuration from '@libs/formatSessionDuration';
import {getSessionEntries, sumEntryCounts} from '@libs/SessionEntries';
import Icon from '@components/Icon';
import {resolvePalette} from '@libs/SessionColorPalettes';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkKey,
} from '@src/types/onyx';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useDrinkProfile from '@hooks/useDrinkProfile';
import {useIsFocused} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import CONST from '@src/CONST';
import SCREENS from '@src/SCREENS';
import Text from '@components/Text';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import {useEffect, useMemo, useState} from 'react';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {getSessionDisplayName} from '@libs/SessionName';
import getFormerMemberNotice from '@libs/getFormerMemberNotice';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import {
  isSessionPrivate,
  visibilityFromIsPrivate,
} from '@libs/SessionVisibility';
import * as DS from '@userActions/DrinkingSession';
import * as PlusActions from '@userActions/Plus';
import * as TipJarPromptActions from '@userActions/TipJarPrompt';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import ScreenWrapper from '@components/ScreenWrapper';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import variables from '@styles/variables';
import {PressableWithoutFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import SessionMenu from '@components/SessionMenu';
import MenuItem from '@components/MenuItem';
import Section from '@components/Section';
import SessionNightSection from '@components/SessionNight';
import SessionPhotoGallery from '@components/SessionPhotoGallery';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import getFeedCardLabel from '@components/SessionFeed/getFeedCardLabel';
import SessionOpRejectionToast from '@components/DrinkingSessionWindow/SessionOpRejectionToast';
import SessionCompanions from '@components/JoinedSession/SessionCompanions';
import SharedSessionPeople from '@components/SharedSession/SharedSessionPeople';
import type {TranslationPaths} from '@src/languages/types';
import MenuItemGroup from '@components/MenuItemGroup';
import Switch from '@components/Switch';
import {useFirebase} from '@context/global/FirebaseContext';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import useResolvedPalette from '@hooks/useResolvedPalette';
import {getSessionNumbers} from '@libs/SessionNumbers';
import FriendSessionSummary from './FriendSessionSummary';
import getViewerPhotos from './SessionPageTop/getViewerPhotos';
import SessionPageNumber from './SessionPageTop/SessionPageNumber';
import SessionPagePhotos from './SessionPageTop/SessionPagePhotos';
import useSessionPageReplay from './SessionPageTop/useSessionPageReplay';
import useSessionPageWidth from './SessionPageTop/useSessionPageWidth';
import useOwnSessionPhotos from './useOwnSessionPhotos';

type MenuData = {
  titleKey?: TranslationPaths;
  description?: string;
  shouldHide?: boolean;
  rightComponent?: React.ReactNode;
  additionalStyles?: StyleProp<ViewStyle>;

  /** Where tapping the row goes. A row without one is read-only. */
  routeName?: Route;
};

type Menu = {
  sectionTranslationKey: TranslationPaths;
  items: MenuData[];
};
type SessionSummaryScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SUMMARY
>;

/**
 * A session's page. A friend's session (`ownerID` in the route) gets its own
 * read-only page while the feed is on; everything else is the user's own.
 */
function SessionSummaryScreen({route}: SessionSummaryScreenProps) {
  const {sessionId, ownerID} = route.params;
  const {auth} = useFirebase();
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  // Whether the replay was on when this screen opened. A flag that arrives
  // later mustn't make another page of the one that is open: it has drawn its
  // night at rest, and a new page would empty it and play. Your own page keeps
  // the top it opened with for the same reason.
  const isReplayEnabled = useFeatureFlag('SESSION_REPLAY');
  const [wasReplayOnAtOpen] = useState(isReplayEnabled);
  const isFriendSession =
    isFeedEnabled && !!ownerID && ownerID !== auth.currentUser?.uid;

  if (isFriendSession) {
    return (
      <FriendSessionSummary
        // Another session is another page: its replay starts from nothing.
        // Without the replay the page is updated in place, as it always was.
        key={wasReplayOnAtOpen ? `${ownerID}/${sessionId}` : undefined}
        sessionId={sessionId}
        ownerID={ownerID}
      />
    );
  }
  return (
    <OwnSessionSummary
      // As on a friend's page: another session is another page, and its
      // replay starts from nothing.
      key={wasReplayOnAtOpen ? sessionId : undefined}
      sessionId={sessionId}
      hasReplayTop={wasReplayOnAtOpen}
    />
  );
}

type OwnSessionSummaryProps = {
  sessionId: DrinkingSessionId;

  /**
   * Whether the page opens with the top a friend's session page has, on which
   * the night plays (docs/session-replay.md, 1 and 4.6): the replay's flag as
   * it was when the screen opened. Without it the page is the one it always
   * was, with its row of three stats.
   */
  hasReplayTop: boolean;
};

/**
 * The signed-in user's own session, which they can edit.
 *
 * With the session replay on, its top is the one a friend's session page has
 * (`SessionPageTop`): the photo with the number on it, or the number and the
 * scale under the name. They say what the row of three stats said, so they
 * take its place, and the night plays on them the first time the session is
 * opened on a device. Everything for managing the session stays where it was.
 */
function OwnSessionSummary({sessionId, hasReplayTop}: OwnSessionSummaryProps) {
  const preferences = useCurrentUserPreferences();
  const drinkingSessionData = useCurrentUserDrinkingSessions();
  /** The user's own drink order, the one the live card's quick-add row uses. */
  const drinkProfile = useDrinkProfile();
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const [session, setSession] = useState<DrinkingSession>(
    DSUtils.extractSessionOrEmpty(sessionId, drinkingSessionData),
  );
  // Whether `session` is the user's session, and not the empty one that
  // stands in until theirs is on the device.
  const [isSessionLoaded, setIsSessionLoaded] = useState(
    () => !!drinkingSessionData?.[sessionId],
  );
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const isFocused = useIsFocused();
  const {auth} = useFirebase();
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  const palette = useResolvedPalette(preferences);
  const dayStartHour = useOwnDayStartHour();
  const [now] = useState(() => Date.now());
  const userID = auth.currentUser?.uid ?? '';
  // The session's number and scale, as the feed card draws them.
  const numbers = useMemo(
    () =>
      isFeedEnabled || hasReplayTop
        ? getSessionNumbers(session, {
            preferences,
            palette,
            ownerID: userID,
            now,
          })
        : undefined,
    [isFeedEnabled, hasReplayTop, session, preferences, palette, userID, now],
  );
  // With the feed on, a tap on a photo opens it in the viewer, which shows the
  // session's number over it, as the feed card does.
  const viewerNumbers = isFeedEnabled ? numbers : undefined;
  // With the replay on, they are the top of the page.
  const topNumbers = hasReplayTop ? numbers : undefined;
  const {
    photos: topPhotos,
    urls: photoUrls,
    onLoadError: onTopPhotoLoadError,
  } = useOwnSessionPhotos(sessionId, session.photos, hasReplayTop);
  const hasTopPhotos = topPhotos.length > 0;
  const topViewerPhotos = useMemo(
    () => getViewerPhotos(topPhotos),
    [topPhotos],
  );
  const [topViewerIndex, setTopViewerIndex] = useState<number | null>(null);
  const pageWidth = useSessionPageWidth();
  // The night plays once the page is in and has the user's session and their
  // preferences: drawn without them every drink would count 0 units. On a
  // timed night it plays in the night's own rhythm, and the page has the
  // section "The night" (docs/session-replay.md, 8).
  const {
    drive,
    nightPhotos,
    night,
    onNumberPress,
    onTouchStart,
    scrollProps,
    onEntryTransitionEnd,
  } = useSessionPageReplay({
    sessionId,
    ownerID: userID,
    numbers: isSessionLoaded && preferences && userID ? topNumbers : undefined,
    session,
    now,
    photos: topPhotos,
    isOn: hasReplayTop,
  });
  // Drinks info
  const totalUnits = DSUtils.calculateTotalUnits(
    session,
    preferences?.drinks_to_units,
    true,
  );
  // Time info
  const sessionDay = DSUtils.getLocalizedSessionDay(
    session,
    dayStartHour,
    CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT,
  );
  const sessionStartTime = DateUtils.getLocalizedTime(
    session.start_time,
    session?.timezone,
  );
  const sessionEndTime = DateUtils.getLocalizedTime(
    session?.end_time,
    session?.timezone,
  );
  const wasLiveSession = session?.type === CONST.SESSION.TYPES.LIVE;
  // A shared session takes no photo changes yet, and its name is the host's to
  // change (RFC §5.2).
  const {isShared, sharedSession, canRename, formerStatus} =
    useSharedSessionAccess(sessionId, session);
  const formerMemberNotice = getFormerMemberNotice(
    session,
    formerStatus,
    translate,
  );
  const hasPhotos = Object.keys(session.photos ?? {}).length > 0;
  const sessionName = getSessionDisplayName(session, dayStartHour);
  // Figure out last drink added
  const lastDrinkEditTimestamp = getLastDrinkAddedTime(session);
  const lastDrinkAdded = lastDrinkEditTimestamp
    ? DateUtils.getLocalizedTime(lastDrinkEditTimestamp, session?.timezone)
    : 'Unknown';

  // Closing a summary is the calm moment Home may use for its one tip-jar ask;
  // whether it actually shows is decided there. Arming on unmount rather than in
  // the back handler covers every way out of this screen: the Confirm button,
  // the header arrow, Android back, the iOS swipe and browser back.
  useEffect(() => () => TipJarPromptActions.armMoment(), []);

  // The same for the page about Kiroku Plus (`useNudge`), which waits for a
  // finished session and comes up a day or so later. Only for one that has just
  // ended: an older one is somebody reading, or adding it now.
  const isPlusMoment = useIsPlusPlanOn() && !session.ongoing;
  const endedAt = session.end_time;
  useEffect(() => {
    if (!isPlusMoment || !endedAt) {
      return;
    }
    return () => PlusActions.armMoment(endedAt);
  }, [isPlusMoment, endedAt]);

  const closeModal = () => {
    // The summary is the flow's leaf: every route into it opens the
    // DrinkingSession modal over its origin (Home, or the day overview), and
    // ending a live session replaces the live screen rather than stacking on
    // it. So leaving is always "close the modal" and the origin is already
    // underneath -- dismissModal instead of navigate(HOME), which would animate
    // twice. The one origin inside the modal is handled in `onBackPress`.
    Navigation.dismissModal();
  };

  /** The header arrow and Confirm. */
  const onBackPress = () => {
    // The notification list is a modal itself and opens the summary inside it,
    // so closing the modal would close the list as well.
    if (
      Navigation.getModalFlowBeneath() ===
      SCREENS.RIGHT_MODAL.NOTIFICATION_CENTER
    ) {
      Navigation.popModalFlow();
      return;
    }
    closeModal();
  };

  const onEditSessionPress = () => {
    (async () => {
      await DS.navigateToEditSessionScreen(sessionId, session); // Use keyextractor to load id
    })();
  };

  const sessionColor = session.blackout
    ? resolvePalette(preferences?.session_color_palette).black
    : convertUnitsToColors(
        totalUnits,
        preferences?.units_to_colors,
        preferences?.session_color_palette,
      );

  /**
   * The details section: everything the hero strip and the breakdown above it
   * do not already say. The name and visibility rows are the edit actions for
   * the two fields this page owns; the rest is read-only context.
   */
  const detailsMenuItemsData: Menu = {
    sectionTranslationKey: 'sessionSummaryScreen.detailsSection.title',
    items: [
      {
        titleKey: 'sessionSummaryScreen.generalSection.name',
        description: sessionName,
        routeName: canRename
          ? ROUTES.DRINKING_SESSION_SESSION_NAME_SCREEN.getRoute(
              sessionId,
              ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId),
            )
          : undefined,
        shouldHide: session.ongoing,
      },
      {
        titleKey: 'liveSessionScreen.private',
        rightComponent: (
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
        ),
        shouldHide: session.ongoing,
      },
      {
        titleKey: 'sessionSummaryScreen.generalSection.sessionColor',
        rightComponent: (
          <View
            style={[
              styles.sessionColorMarker(sessionColor),
              styles.br2,
              StyleUtils.getDerivedSwatchBorderStyle(sessionColor),
            ]}
          />
        ),
      },
      {
        titleKey: 'sessionSummaryScreen.generalSection.startTime',
        description: sessionStartTime,
        shouldHide: !wasLiveSession,
      },
      {
        titleKey: 'sessionSummaryScreen.generalSection.lastDrinkAdded',
        description: lastDrinkAdded,
        shouldHide: !wasLiveSession,
      },
      {
        titleKey: 'sessionSummaryScreen.generalSection.endTime',
        description: sessionEndTime,
        shouldHide: !wasLiveSession,
      },
      {
        titleKey: 'common.blackout',
        description: translate(session.blackout ? 'common.yes' : 'common.no'),
        shouldHide: !session.blackout,
      },
      {
        titleKey: 'common.timezone',
        description: DSUtils.getSessionTimezone(session),
      },
      {
        titleKey: 'sessionSummaryScreen.generalSection.type',
        description: translate(
          wasLiveSession
            ? 'drinkingSession.type.live'
            : 'drinkingSession.type.edit',
        ),
      },
    ],
  };

  /**
   * The session's drinks, per type, read through the entries adapter in ONE
   * pass (RFC decision 1). A legacy session's buckets are converted by the
   * adapter, so this reads the same for both schemas and never touches
   * `drinks` directly. Only types the session actually contains are kept, in
   * the user's own order for a session starting at this hour, so the breakdown
   * leads with what they usually drink rather than with a fixed list.
   */
  const drinkBreakdown = useMemo(() => {
    const countsByKey = new Map<DrinkKey, number>();
    for (const entry of getSessionEntries(session)) {
      countsByKey.set(
        entry.key,
        (countsByKey.get(entry.key) ?? 0) + entry.count,
      );
    }
    const rankedKeys = rankDrinkKeys(drinkProfile, session);
    return DrinkData.map(({key, icon}) => ({
      key,
      icon,
      count: countsByKey.get(key) ?? 0,
    }))
      .filter(({count}) => count > 0)
      .sort((a, b) => rankedKeys.indexOf(a.key) - rankedKeys.indexOf(b.key));
  }, [session, drinkProfile]);

  /** Every drink in the session, however it was logged. */
  const totalDrinks = useMemo(
    () => sumEntryCounts(getSessionEntries(session)),
    [session],
  );

  const sessionDuration = formatSessionDuration(
    DSUtils.calculateSessionLength(session) as number,
  );

  useEffect(() => {
    const newSession = drinkingSessionData?.[sessionId];
    if (!newSession) {
      // Deleted, from the menu or from the edit screen on top of this page. The
      // page is on its way out, so it keeps what it shows until it's gone.
      return;
    }
    setSession(newSession);
    setIsSessionLoaded(true);
  }, [sessionId, drinkingSessionData]);

  const dayLine = wasLiveSession
    ? `${sessionDay} · ${DSUtils.getLocalizedSessionStart(session, dayStartHour)}`
    : sessionDay;

  /** What the session was and when: the same lines under either top. */
  const titleLines = (
    <>
      <Text
        style={styles.textHeadlineH2}
        numberOfLines={2}
        testID="session-detail-name">
        {sessionName}
      </Text>
      <Text style={[styles.textSupporting, styles.mt1]}>{dayLine}</Text>
      {formerMemberNotice ? (
        <Text
          style={[styles.textSupporting, styles.textAlignCenter, styles.mt1]}
          testID="session-membership-notice">
          {formerMemberNotice}
        </Text>
      ) : null}
    </>
  );

  // The number block and the scale are hidden from screen readers, so the
  // lines above them say the numbers, the blackout included.
  const topLabel = topNumbers
    ? [
        getFeedCardLabel(
          {sessionName, day: dayLine, isPrivate: false, numbers: topNumbers},
          translate,
        ),
        formerMemberNotice,
      ]
        .filter(Boolean)
        .join(', ')
    : undefined;

  const page = (
    <>
      <HeaderWithBackButton
        onBackButtonPress={onBackPress}
        customRightButton={
          !session.ongoing && (
            <View style={styles.sessionSummaryActions}>
              <PressableWithoutFeedback
                accessibilityLabel={translate('sessionMenu.edit')}
                accessibilityRole={CONST.ROLE.BUTTON}
                onPress={onEditSessionPress}
                style={styles.touchableButtonImage}
                testID="summary-edit-session">
                <Icon src={KirokuIcons.Edit} fill={theme.heading} />
              </PressableWithoutFeedback>
              <PressableWithoutFeedback
                accessibilityLabel={translate('sessionMenu.open')}
                accessibilityRole={CONST.ROLE.BUTTON}
                onPress={() => setIsMenuVisible(true)}
                style={styles.touchableButtonImage}
                testID="summary-session-menu">
                <Icon
                  src={KirokuIcons.ThreeDots}
                  fill={theme.heading}
                  width={18}
                  height={18}
                />
              </PressableWithoutFeedback>
            </View>
          )
        }
      />
      {/* The user can be here when the server answers a claim from this page. */}
      {isShared && !formerStatus ? (
        <SessionOpRejectionToast
          sessionId={sessionId}
          sharedSession={sharedSession}
          isVisible={isFocused}
        />
      ) : null}
      <ScrollView
        onScrollBeginDrag={scrollProps.onScrollBeginDrag}
        onScroll={scrollProps.onScroll}
        scrollEventThrottle={scrollProps.scrollEventThrottle}
        testID={hasReplayTop ? 'own-session-scroll' : undefined}>
        {topNumbers ? (
          <>
            {hasTopPhotos ? (
              <SessionPagePhotos
                testID="own-session"
                photos={topPhotos}
                numbers={topNumbers}
                width={pageWidth}
                replay={drive}
                nightPhotos={nightPhotos}
                onNumberPress={onNumberPress}
                onOpenPhoto={setTopViewerIndex}
                onLoadError={photo => onTopPhotoLoadError(photo.id)}
              />
            ) : null}
            {/* What the session was and when, under the photo or above the
                  number. */}
            <View
              accessible
              accessibilityLabel={topLabel}
              style={[
                styles.alignItemsCenter,
                styles.ph5,
                hasTopPhotos && styles.pt4,
              ]}
              testID="own-session-summary">
              {titleLines}
            </View>
            {hasTopPhotos ? null : (
              // Without a photo the number closes the top of the page, the
              // scale running edge to edge as it does under a photo.
              <SessionPageNumber
                testID="own-session"
                numbers={topNumbers}
                replay={drive}
                onPress={onNumberPress}
                style={styles.mt3}
              />
            )}
            <View style={styles.sessionPageTopGap} />
          </>
        ) : (
          <>
            {/* Header: what the session was and when. */}
            <View style={[styles.pb4, styles.alignItemsCenter, styles.ph5]}>
              {titleLines}
            </View>
            {/* The three numbers that describe the session, read at a
                  glance. */}
            <View
              style={[
                styles.flexRow,
                styles.justifyContentBetween,
                styles.ph5,
                styles.pb4,
              ]}>
              {[
                {
                  key: 'duration',
                  label: translate(
                    'sessionSummaryScreen.statsSection.duration',
                  ),
                  value: sessionDuration,
                  shouldHide: !wasLiveSession,
                },
                {
                  key: 'units',
                  label: translate('sessionSummaryScreen.generalSection.units'),
                  value: totalUnits.toString(),
                },
                {
                  key: 'drinks',
                  label: translate('sessionSummaryScreen.statsSection.drinks'),
                  value: totalDrinks.toString(),
                },
              ]
                .filter(stat => !stat.shouldHide)
                .map(stat => (
                  <View
                    key={stat.key}
                    style={[styles.flex1, styles.alignItemsCenter]}>
                    <Text
                      style={styles.textHeadlineH2}
                      testID={`session-stat-${stat.key}`}>
                      {stat.value}
                    </Text>
                    <Text style={[styles.textLabelSupporting, styles.mt1]}>
                      {stat.label}
                    </Text>
                  </View>
                ))}
            </View>
          </>
        )}
        {/* Below the hero the page reads as a stack of cards, the way the
              rest of the app groups content: one card per thing the session
              has, so a long session doesn't scroll as one undivided run. */}
        <MenuItemGroup>
          {/* The photos read from the session record itself, so they arrive
                with the rest of it and the calendar sees the same map. */}
          {!isShared || hasPhotos ? (
            <Section
              title={translate('sessionPhotos.title')}
              titleStyles={styles.sectionTitleSimple}
              childrenStyles={styles.pt3}>
              <SessionPhotoGallery
                sessionId={sessionId}
                photos={session.photos}
                canChangePhotos={!isShared}
                viewerNumbers={viewerNumbers}
                photoUrls={photoUrls}
              />
            </Section>
          ) : null}
          {/* A shared session's other people, each with their drinks. */}
          {isShared && !formerStatus ? (
            <SharedSessionPeople sessionId={sessionId} session={session} />
          ) : null}
          {/* Who the user was with, each with a session of their own. */}
          <SessionCompanions sessionId={sessionId} session={session} />
          {/* When the drinks were had, on a timed night, with the replay. */}
          {night ? (
            <SessionNightSection
              night={night}
              replay={drive}
              photos={topPhotos}
            />
          ) : null}
          {/* What was drunk, per type, straight off the entries. One row per
                type: the counts line up in a column, so they can be compared,
                and seven types still read as a list rather than a ragged wrap. */}
          {drinkBreakdown.length > 0 ? (
            <Section
              title={translate('sessionSummaryScreen.drinksSection.title')}
              titleStyles={styles.sectionTitleSimple}
              childrenStyles={styles.pt3}>
              <View>
                {drinkBreakdown.map(({key, icon, count}, index) => (
                  <View
                    key={key}
                    style={[
                      styles.flexRow,
                      styles.alignItemsCenter,
                      index > 0 && styles.mt3,
                    ]}
                    testID={`session-drink-${key}`}>
                    <Icon
                      src={icon}
                      fill={theme.textSupporting}
                      width={variables.iconSizeNormal}
                      height={variables.iconSizeNormal}
                    />
                    <Text
                      style={[styles.textNormal, styles.ml3, styles.flex1]}
                      numberOfLines={1}>
                      {translate(findDrinkNameTranslationKey(key))}
                    </Text>
                    <Text style={[styles.textNormal, styles.textStrong]}>
                      {count}
                    </Text>
                  </View>
                ))}
              </View>
            </Section>
          ) : null}
          {/* The note reads as prose, not as a truncated menu row. */}
          {session.note ? (
            <Section
              title={translate('common.note')}
              titleStyles={styles.sectionTitleSimple}
              childrenStyles={styles.pt3}>
              <Text style={styles.textNormal}>{session.note}</Text>
            </Section>
          ) : null}
          <Section
            title={translate(detailsMenuItemsData.sectionTranslationKey)}
            titleStyles={styles.sectionTitleSimple}
            containerStyles={styles.pb0}
            childrenStyles={styles.pt3}>
            <View>
              {detailsMenuItemsData.items.map((detail, index) =>
                detail?.shouldHide ? null : (
                  <MenuItem
                    // eslint-disable-next-line react/no-array-index-key
                    key={`${detail.titleKey}_${index}`}
                    title={detail.titleKey && translate(detail.titleKey)}
                    titleStyle={styles.plainSectionTitle}
                    description={detail.description}
                    descriptionTextStyle={[
                      styles.textNormalThemeText,
                      styles.mw75,
                      styles.textAlignRight,
                    ]}
                    numberOfLinesDescription={5}
                    wrapperStyle={styles.sectionMenuItemTopDescription}
                    style={[
                      styles.pt0,
                      index !== detailsMenuItemsData.items.length - 1 &&
                        styles.pb0,
                    ]}
                    disabled={!detail.routeName}
                    shouldGreyOutWhenDisabled={false}
                    shouldUseRowFlexDirection
                    shouldShowRightIcon={!!detail.routeName}
                    onPress={
                      detail.routeName
                        ? () => Navigation.navigate(detail.routeName)
                        : undefined
                    }
                    shouldShowRightComponent={!!detail.rightComponent}
                    rightComponent={detail.rightComponent}
                  />
                ),
              )}
            </View>
          </Section>
        </MenuItemGroup>
      </ScrollView>
      <BottomActionBar>
        <Button
          large
          text={translate('common.confirm')}
          onPress={onBackPress}
          style={styles.bottomTabButton}
          success
        />
      </BottomActionBar>
    </>
  );

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      onEntryTransitionEnd={hasReplayTop ? onEntryTransitionEnd : undefined}
      testID={SessionSummaryScreen.displayName}>
      {hasReplayTop ? (
        // Sees every touch on the page and takes none of them: a touch ends a
        // play, and then does what it would have done. Where the night can't
        // be played it has nothing to do and is only a box.
        <View
          style={styles.flex1}
          onStartShouldSetResponderCapture={onTouchStart}
          testID="own-session-page">
          {page}
        </View>
      ) : (
        page
      )}
      <SessionMenu
        sessionId={sessionId}
        session={session}
        isVisible={isMenuVisible}
        onClose={() => setIsMenuVisible(false)}
        isOnSessionPage
        onBeforeDelete={closeModal}
      />
      {/* A photo on top, opened. Outside the view that looks at the page's
          touches, as the menu is. */}
      {topNumbers && topViewerIndex !== null ? (
        <SessionPhotoViewer
          photos={topViewerPhotos}
          initialIndex={topViewerIndex}
          sessionId={sessionId}
          canRemove={!isShared}
          numbers={topNumbers}
          onPhotoLoadError={onTopPhotoLoadError}
          onClose={() => setTopViewerIndex(null)}
        />
      ) : null}
    </ScreenWrapper>
  );
}

SessionSummaryScreen.displayName = 'Session Summary Screen';
export default SessionSummaryScreen;
