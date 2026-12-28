import {useIsFocused} from '@react-navigation/native';
import React, {useMemo, useRef, useState} from 'react';
import {ActivityIndicator, View} from 'react-native';
import CustomStatusBarAndBackground from '@components/CustomStatusBarAndBackground';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import describeFeedItem from '@components/SessionFeed/describeFeedItem';
import getFeedCardLabel from '@components/SessionFeed/getFeedCardLabel';
import useFeedPhotos from '@components/SessionFeed/useFeedPhotos';
import SessionNumberBlock from '@components/SessionNumberBlock';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import type {SessionPhotoViewerPhoto} from '@components/SessionPhotoViewer';
import Text from '@components/Text';
import ThemeProvider from '@components/ThemeProvider';
import useDayStartHour from '@hooks/useDayStartHour';
import useLocalize from '@hooks/useLocalize';
import useReadyAfterScreenTransition from '@hooks/useReadyAfterScreenTransition';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useSessionReplay from '@hooks/useSessionReplay';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import getPlatform from '@libs/getPlatform';
import Navigation from '@libs/Navigation/Navigation';
import {getSessionNumbers} from '@libs/SessionNumbers';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, SessionPhotos} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import FriendSessionPhotos from './FriendSessionPhotos';
import SessionOwnerRow from './SessionOwnerRow';
import useFriendSession from './useFriendSession';

const EMPTY_PHOTOS: SessionPhotos = {};

/** Often enough to notice at once a scroll that began without a touch, as a mouse wheel's does. */
const SCROLL_EVENT_THROTTLE = 16;

type FriendSessionSummaryProps = {
  sessionId: DrinkingSessionId;

  /** Whose session it is: never the signed-in user */
  ownerID: UserID;
};

/**
 * A friend's session, read-only (docs/session-feed.md, 3 and 8.7): their photos
 * and number on top, or without photos the number under their name, then the
 * drinks by type and a way to report it. No edit, no private switch, no note
 * and no timezone: those are the owner's.
 *
 * Everything is worked out with the owner's preferences, so the same night
 * adds up to the same number as on their card and in their calendar.
 *
 * The first time a session is opened on a device its night plays once on the
 * number block (docs/session-replay.md). A tap on the number plays it again,
 * and any other touch or a scroll ends a play where it would have ended.
 */
function FriendSessionSummary({sessionId, ownerID}: FriendSessionSummaryProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const isFocused = useIsFocused();
  const {session, preferences, profile, isLoading} = useFriendSession(
    ownerID,
    sessionId,
  );
  const palette = useResolvedPalette(preferences);
  const [now] = useState(() => Date.now());
  const today = useToday();
  const dayStartHour = useDayStartHour(preferences);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const {photos, onLoadError} = useFeedPhotos(
    sessionId,
    session?.photos ?? EMPTY_PHOTOS,
    ownerID,
  );

  const numbers = useMemo(
    () =>
      session
        ? getSessionNumbers(session, {preferences, palette, ownerID, now})
        : undefined,
    [session, preferences, palette, ownerID, now],
  );

  const viewerPhotos: SessionPhotoViewerPhoto[] = useMemo(
    () =>
      photos.map(({id, photo, signed}) => ({
        id,
        path: photo.path,
        w: photo.w,
        h: photo.h,
        url: signed?.url,
      })),
    [photos],
  );

  // Drawn with no preferences every drink would count 0 units, so the page
  // waits for them; without them in the end the friend can't be read. It waits
  // for the owner's profile too, or the page would open with no name on it.
  const shownNumbers =
    session && preferences && !(!profile && isLoading) ? numbers : undefined;

  // The night plays once the page is in and has something to show, never on
  // the spinner.
  const {isReady: didArrive, onEntryTransitionEnd} =
    useReadyAfterScreenTransition();
  const {
    drive,
    isPlaying,
    canReplay,
    replay: playAgain,
    finish,
  } = useSessionReplay({
    sessionId,
    ownerID,
    numbers: shownNumbers,
    isReady: didArrive && !!shownNumbers,
  });
  // Any touch puts the block at rest, from the page's first frame on: a play
  // ends where it would have ended, and one that was still waiting for the
  // page never starts behind whatever the touch opens. The touch that did so
  // doesn't also start the next play.
  const didTouchEndPlayRef = useRef(false);
  const onTouchStart = () => {
    didTouchEndPlayRef.current = isPlaying;
    finish();
    // Only looking: the touch goes on to whatever it landed on.
    return false;
  };
  const onNumberPress = () => {
    if (didTouchEndPlayRef.current) {
      return;
    }
    playAgain();
  };
  // A scroll puts the block at rest too. On a phone that is a drag, which a
  // touch began. A phone also scrolls a page by itself while it comes in
  // (insets, layout), and those must not end the play, so only a browser, where
  // a wheel or a key scrolls with no touch at all, listens to every scroll.
  const onScrollStart = isPlaying ? finish : undefined;
  const hearsEveryScroll = getPlatform() === CONST.PLATFORM.WEB;

  const goBack = () => Navigation.goBack();

  if (!session || !shownNumbers) {
    return (
      <ScreenWrapper
        shouldShowOfflineIndicator={false}
        onEntryTransitionEnd={onEntryTransitionEnd}
        testID={FriendSessionSummary.displayName}>
        <HeaderWithBackButton onBackButtonPress={goBack} />
        <View
          style={[
            styles.flex1,
            styles.alignItemsCenter,
            styles.justifyContentCenter,
            styles.ph5,
          ]}>
          {isLoading ? (
            <ActivityIndicator size="large" color={theme.spinner} />
          ) : (
            <Text
              style={[styles.textSupporting, styles.textAlignCenter]}
              testID="friend-session-unavailable">
              {translate('sessionSummaryScreen.friend.unavailable')}
            </Text>
          )}
        </View>
      </ScreenWrapper>
    );
  }

  const hasPhotos = photos.length > 0;
  const {ownerName, sessionName, day} = describeFeedItem(
    {ownerID, sessionId, session, isOwn: false},
    profile,
    dayStartHour,
    today,
    translate,
  );
  // The scale is hidden from screen readers, so this says the blackout.
  const summaryLabel = getFeedCardLabel(
    {
      ownerName,
      sessionName,
      day,
      isPrivate: false,
      caption: session.caption,
      numbers: shownNumbers,
    },
    translate,
  );

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      // The photo runs up under the status bar.
      includePaddingTop={!hasPhotos}
      onEntryTransitionEnd={onEntryTransitionEnd}
      testID={FriendSessionSummary.displayName}>
      {hasPhotos && isFocused ? (
        // The photo is dark behind the status bar in both themes.
        <ThemeProvider theme={CONST.THEME.DARK}>
          <CustomStatusBarAndBackground isNested />
        </ThemeProvider>
      ) : null}
      {/* Sees every touch on the page and takes none of them. Where the
          night can't be played it has nothing to do and is only a box. */}
      <View
        style={styles.flex1}
        onStartShouldSetResponderCapture={canReplay ? onTouchStart : undefined}
        testID="friend-session-page">
        {hasPhotos ? null : <HeaderWithBackButton onBackButtonPress={goBack} />}
        <ScrollView
          contentContainerStyle={styles.pb5}
          onScrollBeginDrag={onScrollStart}
          onScroll={hearsEveryScroll ? onScrollStart : undefined}
          scrollEventThrottle={
            hearsEveryScroll && isPlaying ? SCROLL_EVENT_THROTTLE : undefined
          }
          testID="friend-session-scroll">
          {hasPhotos ? (
            <FriendSessionPhotos
              photos={photos}
              numbers={shownNumbers}
              width={windowWidth}
              replay={drive}
              onNumberPress={canReplay ? onNumberPress : undefined}
              onOpenPhoto={setViewerIndex}
              onLoadError={onLoadError}
              onBackPress={goBack}
            />
          ) : null}
          <View
            accessible
            accessibilityLabel={summaryLabel}
            style={[styles.ph4, hasPhotos && styles.pt4]}
            testID="friend-session-summary">
            <SessionOwnerRow
              photoUrl={profile?.photo_url}
              name={ownerName}
              description={`${sessionName} · ${day}`}
              isLive={shownNumbers.isLive}
            />
            {session.caption ? (
              <Text
                style={[styles.textNormal, styles.mt3]}
                testID="friend-session-caption">
                {session.caption}
              </Text>
            ) : null}
          </View>
          {hasPhotos ? null : (
            // Without a photo the number closes the top of the page, the scale
            // running edge to edge as it does under a photo.
            <View
              style={styles.mt3}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              {canReplay ? (
                // Not a button to a screen reader: the page's label says the
                // numbers, and a replay adds nothing to them.
                <PressableWithoutFeedback
                  accessible={false}
                  onPress={onNumberPress}
                  testID="friend-session-replay">
                  <SessionNumberBlock
                    numbers={shownNumbers}
                    surfaceColor={theme.appBG}
                    rowStyle={styles.ph4}
                    scaleStyle={styles.friendSessionScale}
                    replay={drive}
                  />
                </PressableWithoutFeedback>
              ) : (
                <SessionNumberBlock
                  numbers={shownNumbers}
                  surfaceColor={theme.appBG}
                  rowStyle={styles.ph4}
                  scaleStyle={styles.friendSessionScale}
                />
              )}
            </View>
          )}
          <View style={styles.friendSessionDrinksGap} />
          {shownNumbers.drinkCounts.length > 0 ? (
            <Section
              title={translate('sessionSummaryScreen.drinksSection.title')}
              titleStyles={styles.sectionTitleSimple}
              containerStyles={styles.mb3}
              childrenStyles={styles.pt3}>
              <View>
                {shownNumbers.drinkCounts.map(({key, count}, index) => {
                  const icon = DrinkData.find(drink => drink.key === key)?.icon;
                  return (
                    <View
                      key={key}
                      style={[
                        styles.flexRow,
                        styles.alignItemsCenter,
                        index > 0 && styles.mt3,
                      ]}
                      testID={`friend-session-drink-${key}`}>
                      {icon ? (
                        <Icon
                          src={icon}
                          fill={theme.textSupporting}
                          width={variables.iconSizeNormal}
                          height={variables.iconSizeNormal}
                        />
                      ) : null}
                      <Text
                        style={[styles.textNormal, styles.ml3, styles.flex1]}
                        numberOfLines={1}>
                        {translate(findDrinkNameTranslationKey(key))}
                      </Text>
                      <Text style={[styles.textNormal, styles.textStrong]}>
                        {count}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Section>
          ) : null}
          <PressableWithFeedback
            accessibilityLabel={translate('sessionSummaryScreen.friend.report')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() =>
              Navigation.navigate(
                ROUTES.PROFILE_REPORT_USER.getRoute(
                  ownerID,
                  undefined,
                  sessionId,
                ),
              )
            }
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              styles.mh4,
              styles.ph5,
              styles.friendSessionReportRow,
            ]}
            testID="friend-session-report">
            <Icon
              src={KirokuIcons.Info}
              fill={theme.icon}
              width={variables.iconSizeNormal}
              height={variables.iconSizeNormal}
            />
            <Text style={[styles.textNormal, styles.ml3, styles.flex1]}>
              {translate('sessionSummaryScreen.friend.report')}
            </Text>
          </PressableWithFeedback>
        </ScrollView>
      </View>
      {viewerIndex === null ? null : (
        <SessionPhotoViewer
          photos={viewerPhotos}
          initialIndex={viewerIndex}
          sessionId={sessionId}
          ownerID={ownerID}
          numbers={shownNumbers}
          onPhotoLoadError={photoId => {
            const photo = photos.find(({id}) => id === photoId);
            if (photo) {
              onLoadError(photo);
            }
          }}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </ScreenWrapper>
  );
}

FriendSessionSummary.displayName = 'Friend Session Summary Screen';

export default FriendSessionSummary;
