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
import getFeedCardLabel from '@components/SessionFeed/getFeedCardLabel';
import useFeedPhotos from '@components/SessionFeed/useFeedPhotos';
import SessionNumberBlock from '@components/SessionNumberBlock';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import type {SessionPhotoViewerPhoto} from '@components/SessionPhotoViewer';
import Text from '@components/Text';
import ThemeProvider from '@components/ThemeProvider';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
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

/** The gap before the drinks, and between the drinks and the report row. */
const BEFORE_DRINKS = 20;
const REPORT_ROW_HEIGHT = 52;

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

  const goBack = () => Navigation.goBack();

  // Drawn with no preferences every drink would count 0 units, so the page
  // waits for them; without them in the end the friend can't be read. It waits
  // for the owner's profile too, or the page would open with no name on it.
  if (!session || !numbers || !preferences || (!profile && isLoading)) {
    return (
      <ScreenWrapper
        shouldShowOfflineIndicator={false}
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
    now,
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
      numbers,
    },
    translate,
  );

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      // The photo runs up under the status bar.
      includePaddingTop={!hasPhotos}
      testID={FriendSessionSummary.displayName}>
      {hasPhotos && isFocused ? (
        // The photo is dark behind the status bar in both themes.
        <ThemeProvider theme={CONST.THEME.DARK}>
          <CustomStatusBarAndBackground isNested />
        </ThemeProvider>
      ) : null}
      {hasPhotos ? null : <HeaderWithBackButton onBackButtonPress={goBack} />}
      <ScrollView contentContainerStyle={styles.pb5}>
        {hasPhotos ? (
          <FriendSessionPhotos
            photos={photos}
            numbers={numbers}
            width={windowWidth}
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
            isLive={numbers.isLive}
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
            <SessionNumberBlock
              numbers={numbers}
              surfaceColor={theme.appBG}
              rowStyle={styles.ph4}
              scaleStyle={{marginTop: 10}}
            />
          </View>
        )}
        <View style={{height: BEFORE_DRINKS}} />
        {numbers.drinkCounts.length > 0 ? (
          <Section
            title={translate('sessionSummaryScreen.drinksSection.title')}
            titleStyles={styles.sectionTitleSimple}
            containerStyles={styles.mb3}
            childrenStyles={styles.pt3}>
            <View>
              {numbers.drinkCounts.map(({key, count}, index) => {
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
            {
              minHeight: REPORT_ROW_HEIGHT,
              borderRadius: variables.componentBorderRadiusCard,
              backgroundColor: theme.cardBG,
            },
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
      {viewerIndex === null ? null : (
        <SessionPhotoViewer
          photos={viewerPhotos}
          initialIndex={viewerIndex}
          sessionId={sessionId}
          ownerID={ownerID}
          numbers={numbers}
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
