import React, {useEffect, useState, useSyncExternalStore} from 'react';
import {BackHandler, Linking, View} from 'react-native';
import Button from '@components/Button';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ProfileImage from '@components/ProfileImage';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import Switch from '@components/Switch';
import Text from '@components/Text';
import useFriendsData from '@hooks/useFriendsData';
import useLocalize from '@hooks/useLocalize';
import useLocationAccess from '@hooks/useLocationAccess';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import {
  getLocationProblem,
  subscribeToLocationProblem,
} from '@libs/Nearby/locationProblem';
import Navigation from '@libs/Navigation/Navigation';
import type {LocationAccess} from '@libs/Permissions/getLocationAccess/types';
import requestPermission from '@libs/Permissions/requestPermission';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as Nearby from '@userActions/Nearby';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {UserID} from '@src/types/onyx/OnyxCommon';

const HOW_IT_WORKS = [
  'nearbyFriends.settings.howItWorksRunning',
  'nearbyFriends.settings.howItWorksBoth',
  'nearbyFriends.settings.howItWorksSquare',
  'nearbyFriends.settings.howItWorksDeleted',
  'nearbyFriends.settings.howItWorksSilent',
] as const satisfies readonly TranslationPaths[];

type FriendRowProps = {
  friendID: UserID;
  displayName: string;
  photoUrl: string | undefined;
  isPicked: boolean;
  isDisabled: boolean;
  onToggle: (isPicked: boolean) => void;
};

/** A friend with a switch, laid out like the rows of the blocked users. */
function FriendRow({
  friendID,
  displayName,
  photoUrl,
  isPicked,
  isDisabled,
  onToggle,
}: FriendRowProps) {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  return (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.justifyContentBetween,
        styles.pv2,
      ]}
      testID={`nearby-settings-friend-${friendID}`}>
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.flex1,
          styles.mr3,
        ]}>
        <ProfileImage photoUrl={photoUrl} style={styles.avatarMedium} />
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.ml3, styles.flex1, styles.textNormal]}>
          {displayName}
        </Text>
      </View>
      <Switch
        accessibilityLabel={translate(
          'nearbyFriends.settings.friendSwitchA11y',
          {displayName},
        )}
        isOn={isPicked}
        onToggle={onToggle}
        disabled={isDisabled}
      />
    </View>
  );
}

/** Which switches are on their way to being on. */
type TurningOn = {isMain: boolean; friendIDs: UserID[]};

const NOTHING: TurningOn = {isMain: false, friendIDs: []};

/**
 * Whether the app may read the position, asking for it if it may not yet. The
 * screen itself says what a denial means, so the helper's alert stays out.
 */
async function askForLocation(
  refreshAccess: () => Promise<LocationAccess>,
): Promise<boolean> {
  if ((await refreshAccess()) === 'precise') {
    return true;
  }
  return requestPermission('location', {shouldAlertOnDenial: false});
}

function NearbyFriendsSettings() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const {isOffline} = useNetwork();
  const {isReady, isOn, isOnElsewhere, friendIDs, pickedFriendIDs, takesPart} =
    useNearbyFriends();
  const {profileList} = useFriendsData(friendIDs);
  const {access, refresh: refreshAccess} = useLocationAccess();
  const lastLocationProblem = useSyncExternalStore(
    subscribeToLocationProblem,
    getLocationProblem,
  );
  // Nothing is read while nothing is sent, so the last one says nothing then.
  const locationProblem = takesPart ? lastLocationProblem : undefined;
  const isWeb = getPlatform() === CONST.PLATFORM.WEB;

  // Turning on waits for the server, so the switches move ahead of it. Turning
  // off holds at once and needs nothing here.
  const [turningOn, setTurningOn] = useState<TurningOn>(NOTHING);
  const [hasFailed, setHasFailed] = useState(false);
  // The user tried to turn it on and the system wouldn't give the position.
  const [wasRefused, setWasRefused] = useState(false);
  const [isAskingAgain, setIsAskingAgain] = useState(false);

  const isSwitchOn = isOn || turningOn.isMain;
  // Turning it off works offline, turning it on doesn't.
  const needsNetwork = isOffline && !isSwitchOn;
  const isPicked = (friendID: UserID) =>
    isSwitchOn &&
    (pickedFriendIDs.includes(friendID) ||
      turningOn.friendIDs.includes(friendID));

  const friends = friendIDs
    .map(friendID => ({
      friendID,
      displayName: profileList[friendID]?.display_name?.trim(),
      photoUrl: profileList[friendID]?.photo_url,
    }))
    .filter((friend): friend is typeof friend & {displayName: string} =>
      Boolean(friend.displayName),
    )
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const notPickedIDs = friends
    .map(({friendID}) => friendID)
    .filter(friendID => !isPicked(friendID));

  const turnOn = async (): Promise<void> => {
    setHasFailed(false);
    setWasRefused(false);
    setTurningOn(current => ({...current, isMain: true}));
    try {
      // No permission, no switch. What to do about it is said under it.
      const isGranted = await askForLocation(refreshAccess);
      if (isGranted) {
        await Nearby.turnOnNearby();
      } else {
        setWasRefused(true);
      }
      await refreshAccess();
    } catch {
      setHasFailed(true);
    }
    setTurningOn(current => ({...current, isMain: false}));
  };

  const onToggle = (next: boolean) => {
    if (turningOn.isMain || next === isSwitchOn) {
      return;
    }
    if (next) {
      turnOn();
      return;
    }
    setHasFailed(false);
    Nearby.turnOffNearby();
  };

  const pick = async (pickedIDs: UserID[]): Promise<void> => {
    setHasFailed(false);
    setTurningOn(current => ({
      ...current,
      friendIDs: [...current.friendIDs, ...pickedIDs],
    }));
    try {
      await Nearby.turnOnNearbyFriends(pickedIDs);
    } catch {
      setHasFailed(true);
    }
    setTurningOn(current => ({
      ...current,
      friendIDs: current.friendIDs.filter(id => !pickedIDs.includes(id)),
    }));
  };

  const onToggleFriend = (friendID: UserID, next: boolean) => {
    if (turningOn.friendIDs.includes(friendID) || next === isPicked(friendID)) {
      return;
    }
    if (next) {
      pick([friendID]);
      return;
    }
    setHasFailed(false);
    Nearby.turnOffNearbyFriend(friendID);
  };

  // Only for a browser that won't say whether location is allowed.
  const allowLocation = async (): Promise<void> => {
    setIsAskingAgain(true);
    const isGranted = await requestPermission('location', {
      shouldAlertOnDenial: false,
    });
    await refreshAccess();
    setWasRefused(!isGranted);
    setIsAskingAgain(false);
  };

  // Match PrivacyScreen: the system back press goes back through the app's
  // navigation stack rather than the OS default.
  useEffect(() => {
    // BackHandler is native-only; on web it warns and no-ops, so skip it.
    if (isWeb) {
      return;
    }
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        Navigation.goBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [isWeb]);

  // Said while it's on and can't work, and after a try that couldn't turn it on.
  const renderLocationProblem = () => {
    if ((!isOn && !wasRefused) || access === undefined) {
      return null;
    }
    let messageKey: TranslationPaths;
    // Nothing in the settings helps against a basement.
    let hasSettingsButton = !isWeb;
    if (access === 'unknown') {
      // Asked, and still no position and no denial either.
      messageKey = wasRefused
        ? 'privacyScreen.trackLocationDuringSessions.permissionBlocked'
        : 'nearbyFriends.settings.allowAgain';
    } else if (access === 'none') {
      messageKey = isWeb
        ? 'nearbyFriends.settings.allowInBrowser'
        : 'nearbyFriends.settings.permissionOff';
    } else if (access === 'approximate' || locationProblem === 'rough') {
      messageKey = 'nearbyFriends.settings.preciseOff';
    } else if (locationProblem === 'none') {
      messageKey = 'nearbyFriends.settings.noPosition';
      hasSettingsButton = false;
    } else {
      return null;
    }
    return (
      <View
        style={[styles.flexRow, styles.alignItemsCenter, styles.mt4]}
        testID="nearby-settings-location">
        <Text style={[styles.textMicroSupporting, styles.flex1, styles.mr3]}>
          {translate(messageKey)}
        </Text>
        {access === 'unknown' ? (
          <Button
            small
            text={translate('nearbyFriends.settings.allowLocation')}
            onPress={() => {
              allowLocation();
            }}
            isLoading={isAskingAgain}
            testID="nearby-settings-allow-location"
          />
        ) : null}
        {hasSettingsButton ? (
          <Button
            small
            text={translate('nearbyFriends.settings.openSettings')}
            onPress={() => {
              Linking.openSettings();
            }}
          />
        ) : null}
      </View>
    );
  };

  const renderFriends = () => {
    if (friendIDs.length === 0) {
      return (
        <Text style={[styles.textMicroSupporting, styles.mb4]}>
          {translate('nearbyFriends.settings.noFriends')}
        </Text>
      );
    }
    return (
      <>
        <Text style={[styles.textMicroSupporting, styles.mb3]}>
          {translate(
            isOn
              ? 'nearbyFriends.settings.friendsDescription'
              : 'nearbyFriends.settings.friendsOff',
          )}
        </Text>
        {isOn ? (
          <View style={[styles.flexRow, styles.mb3]}>
            <Button
              small
              text={translate('nearbyFriends.settings.turnOnForAll')}
              onPress={() => {
                pick(notPickedIDs);
              }}
              isDisabled={isOffline || notPickedIDs.length === 0}
              testID="nearby-settings-all"
            />
          </View>
        ) : null}
        {friends.map(({friendID, displayName, photoUrl}) => (
          <FriendRow
            key={friendID}
            friendID={friendID}
            displayName={displayName}
            photoUrl={photoUrl}
            isPicked={isPicked(friendID)}
            isDisabled={!isOn || (isOffline && !isPicked(friendID))}
            onToggle={next => onToggleFriend(friendID, next)}
          />
        ))}
      </>
    );
  };

  const renderSettings = () => (
    <ScrollView contentContainerStyle={[styles.w100]}>
      <Section isCentralPane>
        <View style={styles.sectionMenuItemTopDescription}>
          <Text style={[styles.textNormal, styles.mb5]}>
            {translate('nearbyFriends.settings.intro')}
          </Text>
          <View
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              styles.justifyContentBetween,
            ]}
            testID="nearby-settings-main">
            <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
              <Text style={[styles.textNormal, styles.textStrong]}>
                {translate('nearbyFriends.title')}
              </Text>
              {/* The switch is where somebody says yes, so what is sent stands right beside it. */}
              <Text
                style={[styles.textMicroSupporting, styles.mt1]}
                testID="nearby-settings-what-is-sent">
                {translate('nearbyFriends.settings.switchDescription')}
              </Text>
              {isOnElsewhere ? (
                <Text style={[styles.textMicroSupporting, styles.mt1]}>
                  {translate('nearbyFriends.settings.onOtherDevice')}
                </Text>
              ) : null}
            </View>
            <Switch
              accessibilityLabel={translate('nearbyFriends.title')}
              isOn={isSwitchOn}
              onToggle={onToggle}
              disabled={needsNetwork}
            />
          </View>
          {needsNetwork ? (
            <Text style={[styles.textMicroSupporting, styles.mt4]}>
              {translate('common.thisFeatureRequiresInternet')}
            </Text>
          ) : null}
          {renderLocationProblem()}
          {hasFailed ? (
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textDanger,
                styles.mt4,
              ]}
              testID="nearby-settings-error">
              {translate('nearbyFriends.settings.saveFailed')}
            </Text>
          ) : null}
        </View>
      </Section>
      <Section
        title={translate('nearbyFriends.settings.friends')}
        titleStyles={styles.textStrong}
        isCentralPane
        childrenStyles={styles.pt3}>
        <View style={styles.sectionMenuItemTopDescription}>
          {renderFriends()}
        </View>
      </Section>
      <Section
        title={translate('nearbyFriends.settings.howItWorks')}
        titleStyles={styles.textStrong}
        isCentralPane
        childrenStyles={styles.pt3}>
        <View style={styles.sectionMenuItemTopDescription}>
          {HOW_IT_WORKS.map(key => (
            <Text key={key} style={[styles.textNormal, styles.mb3]}>
              {translate(key)}
            </Text>
          ))}
        </View>
      </Section>
    </ScrollView>
  );

  // The switch waits for the moment it takes to know whether it's on here, so
  // that it never shows as off and jumps.
  return (
    <ScreenWrapper testID={NearbyFriendsScreen.displayName}>
      <HeaderWithBackButton
        title={translate('nearbyFriends.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      {isReady ? renderSettings() : null}
    </ScreenWrapper>
  );
}

/**
 * Settings, Privacy, Nearby friends (docs/nearby-join.md, 3.1). The switches
 * work on the one device this is turned on for; on any other they show as off.
 */
function NearbyFriendsScreen() {
  const {isAvailable} = useNearbyFriends();
  if (!isAvailable) {
    return <NotFoundScreen />;
  }
  return <NearbyFriendsSettings />;
}

NearbyFriendsScreen.displayName = 'NearbyFriendsScreen';

export default NearbyFriendsScreen;
