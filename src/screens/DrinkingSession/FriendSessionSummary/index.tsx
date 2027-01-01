import {useIsFocused} from '@react-navigation/native';
import React, {useMemo, useState} from 'react';
import {ActivityIndicator, View} from 'react-native';
import CustomStatusBarAndBackground from '@components/CustomStatusBarAndBackground';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import describeFeedItem from '@components/SessionFeed/describeFeedItem';
import SessionNightSection from '@components/SessionNight';
import getFeedCardLabel from '@components/SessionFeed/getFeedCardLabel';
import openFeedProfile from '@components/SessionFeed/openFeedProfile';
import useFeedPhotos from '@components/SessionFeed/useFeedPhotos';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import Text from '@components/Text';
import ThemeProvider from '@components/ThemeProvider';
import useDayStartHour from '@hooks/useDayStartHour';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import Navigation from '@libs/Navigation/Navigation';
import {getSessionNumbers} from '@libs/SessionNumbers';
import getViewerPhotos from '@screens/DrinkingSession/SessionPageTop/getViewerPhotos';
import SessionPageNumber from '@screens/DrinkingSession/SessionPageTop/SessionPageNumber';
import SessionPagePhotos from '@screens/DrinkingSession/SessionPageTop/SessionPagePhotos';
import useSessionPageReplay from '@screens/DrinkingSession/SessionPageTop/useSessionPageReplay';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, SessionPhotos} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import SessionOwnerRow from './SessionOwnerRow';
import useFriendSession from './useFriendSession';

const EMPTY_PHOTOS: SessionPhotos = {};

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
 * and any other touch or a scroll ends a play where it would have ended. The
 * top that plays it, and what the page does for it, are the ones your own
 * session page has (`SessionPageTop`).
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

  const viewerPhotos = useMemo(() => getViewerPhotos(photos), [photos]);

  // Drawn with no preferences every drink would count 0 units, so the page
  // waits for them; without them in the end the friend can't be read. It waits
  // for the owner's profile too, or the page would open with no name on it.
  const shownNumbers =
    session && preferences && !(!profile && isLoading) ? numbers : undefined;

  // The night plays once the page is in and has something to show, never on
  // the spinner.
  // On a timed night it plays in the night's own rhythm, and the page has the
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
    ownerID,
    numbers: shownNumbers,
    session,
    now,
    photos,
  });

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
  // The scale is hidden from screen readers, so this says the blackout. The
  // caption is read where it stands.
  const summaryLabel = getFeedCardLabel(
    {
      ownerName,
      sessionName,
      day,
      isPrivate: false,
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
        onStartShouldSetResponderCapture={onTouchStart}
        testID="friend-session-page">
        {hasPhotos ? null : <HeaderWithBackButton onBackButtonPress={goBack} />}
        <ScrollView
          contentContainerStyle={styles.pb5}
          onScrollBeginDrag={scrollProps.onScrollBeginDrag}
          onScroll={scrollProps.onScroll}
          scrollEventThrottle={scrollProps.scrollEventThrottle}
          testID="friend-session-scroll">
          {hasPhotos ? (
            <SessionPagePhotos
              testID="friend-session"
              photos={photos}
              numbers={shownNumbers}
              width={windowWidth}
              replay={drive}
              nightPhotos={nightPhotos}
              onNumberPress={onNumberPress}
              onOpenPhoto={setViewerIndex}
              onLoadError={onLoadError}
              onBackPress={goBack}
            />
          ) : null}
          <View
            style={[styles.ph4, hasPhotos && styles.pt4]}
            testID="friend-session-summary">
            <SessionOwnerRow
              photoUrl={profile?.photo_url}
              name={ownerName}
              description={`${sessionName} · ${day}`}
              isLive={shownNumbers.isLive}
              summary={summaryLabel}
              onPress={() => openFeedProfile(ownerID)}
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
            <SessionPageNumber
              testID="friend-session"
              numbers={shownNumbers}
              replay={drive}
              onPress={onNumberPress}
              style={styles.mt3}
            />
          )}
          <View style={styles.sessionPageTopGap} />
          {night ? (
            <SessionNightSection
              night={night}
              replay={drive}
              photos={photos}
              containerStyles={styles.mb3}
            />
          ) : null}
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
