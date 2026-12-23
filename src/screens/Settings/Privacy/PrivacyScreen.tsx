import React, {useEffect, useRef, useState} from 'react';
import {BackHandler, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import showAlert from '@components/Alert';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useFeatureFlag from '@hooks/useFeatureFlag';
import Navigation from '@libs/Navigation/Navigation';
import getPlatform from '@libs/getPlatform';
import {getDefaultSessionVisibility} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import ScreenWrapper from '@components/ScreenWrapper';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import useLocalize from '@hooks/useLocalize';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import Switch from '@components/Switch';
import Text from '@components/Text';
import Button from '@components/Button';
import ConfirmModal from '@components/ConfirmModal';
import MenuItem from '@components/MenuItem';
import ErrorMessageRow from '@components/ErrorMessageRow';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import SessionVisibilityChoice from '@components/SessionVisibilityChoice';
import type {SessionVisibility} from '@src/types/onyx';
import ROUTES from '@src/ROUTES';
import * as FriendSuggestions from '@userActions/FriendSuggestions';
import * as Preferences from '@userActions/Preferences';
import * as Privacy from '@userActions/Privacy';
import * as SessionLocations from '@userActions/SessionLocations';
import checkPermission from '@libs/Permissions/checkPermission';
import requestPermission from '@libs/Permissions/requestPermission';
import ONYXKEYS from '@src/ONYXKEYS';

function PrivacyScreen() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const {isOffline} = useNetwork();
  const dataVisibility = useCurrentUserDataVisibility();
  const [privacyMetadata] = useOnyx(ONYXKEYS.PRIVACY_METADATA);
  const preferences = useCurrentUserPreferences();
  const {auth} = useFirebase();
  const user = auth.currentUser;
  const areProductEventsEnabled = useFeatureFlag('PRODUCT_EVENTS');
  // Who sees new sessions comes with the feed (docs/session-feed.md, 4.4).
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  const areSuggestionsEnabled = useFeatureFlag('FRIEND_SUGGESTIONS');
  const [friendSuggestions, friendSuggestionsMeta] = useOnyx(
    ONYXKEYS.FRIEND_SUGGESTIONS,
  );
  const {
    isAvailable: isNearbyFriendsAvailable,
    isReady: isNearbyFriendsReady,
    isOn: isNearbyFriendsOn,
  } = useNearbyFriends();

  // Absent means friends, as on the server.
  const persistedDefaultVisibility = getDefaultSessionVisibility(preferences);
  const [pendingDefaultVisibility, setPendingDefaultVisibility] =
    useState<SessionVisibility | null>(null);
  // Once the stored value has caught up, it's the one to show again, so a
  // change made on another device later still comes through.
  if (
    pendingDefaultVisibility !== null &&
    pendingDefaultVisibility === persistedDefaultVisibility
  ) {
    setPendingDefaultVisibility(null);
  }
  const displayDefaultVisibility =
    pendingDefaultVisibility ?? persistedDefaultVisibility;

  // Absent ⇒ enabled (legitimate-interest opt-out default).
  const isCrashReportingEnabled =
    preferences?.crash_reporting_enabled !== false;

  // Absent ⇒ off: nothing is collected before somebody says yes.
  const isUsageDataEnabled = preferences?.usage_data_enabled === true;

  // Absent ⇒ off (strict opt-in consent default).
  const isEmailMarketingEnabled = preferences?.email_marketing_consent === true;

  const persistedTrackLocation =
    preferences?.track_location_during_sessions === true;
  const [pendingTrackLocation, setPendingTrackLocation] = useState<
    boolean | null
  >(null);
  // As above: from there on the stored value shows, also if it goes back.
  if (
    pendingTrackLocation !== null &&
    pendingTrackLocation === persistedTrackLocation
  ) {
    setPendingTrackLocation(null);
  }
  const [savingTrackLocation, setSavingTrackLocation] = useState(false);
  const displayTrackLocation = pendingTrackLocation ?? persistedTrackLocation;
  // Set when the browser would not give the location. Native says so itself,
  // with an alert from `requestPermission`.
  const [isLocationBlocked, setIsLocationBlocked] = useState(false);

  const isHiddenFromAll = dataVisibility?.hide_from_all === true;

  // Absent means on for both: suggestions are there unless somebody says no.
  const areSuggestionsOff = friendSuggestions?.is_off === true;
  const areSuggestionsShown = !areSuggestionsOff;
  const isSuggestedToOthers = dataVisibility?.hide_from_suggestions !== true;

  const [showPurgeConfirmModal, setShowPurgeConfirmModal] = useState(false);
  const purge = privacyMetadata?.locationPurge;
  let purgeStatus: string | undefined;
  if (purge?.pendingAction) {
    purgeStatus = translate(
      isOffline
        ? 'privacyScreen.clearLocationHistory.queued'
        : 'privacyScreen.clearLocationHistory.pending',
    );
  } else if (purge?.isConfirmed) {
    purgeStatus = translate('privacyScreen.clearLocationHistory.success');
  }

  const onToggleHideFromAll = (next: boolean) => {
    if (next === isHiddenFromAll || !user) {
      return;
    }
    Privacy.setHideFromAllFriends(next, privacyMetadata?.hideFromAll);
  };

  const onToggleSuggestions = (next: boolean) => {
    if (next === areSuggestionsShown) {
      return;
    }
    Privacy.setFriendSuggestionsEnabled(
      next,
      privacyMetadata?.friendSuggestions,
    );
  };

  const onToggleSuggestedToOthers = (next: boolean) => {
    if (next === isSuggestedToOthers) {
      return;
    }
    Privacy.setHideFromSuggestions(!next, privacyMetadata?.hideFromSuggestions);
  };

  const onChangeDefaultVisibility = (next: SessionVisibility) => {
    if (next === displayDefaultVisibility) {
      return;
    }
    // Queued and replayed offline, with the new value merged into the
    // preferences at once, so the pending value only bridges the render.
    setPendingDefaultVisibility(next);
    Preferences.updatePreferences({default_session_visibility: next});
  };

  const onToggleCrashReporting = (next: boolean) => {
    if (next === isCrashReportingEnabled) {
      return;
    }
    Preferences.updatePreferences({crash_reporting_enabled: next});
  };

  const onToggleUsageData = (next: boolean) => {
    if (next === isUsageDataEnabled) {
      return;
    }
    Privacy.setUsageDataEnabled(next, privacyMetadata?.usageData);
  };

  const onToggleEmailMarketing = (next: boolean) => {
    if (next === isEmailMarketingEnabled) {
      return;
    }
    Preferences.updatePreferences({email_marketing_consent: next});
  };

  const onToggleTrackLocation = (next: boolean) => {
    if (savingTrackLocation || next === displayTrackLocation) {
      return;
    }
    setPendingTrackLocation(next);
    setSavingTrackLocation(true);
    setIsLocationBlocked(false);
    // Never persist "enabled" without the OS grant. On denial the toggle goes
    // back, and native alerts the user itself; the web gets a line under it.
    const permissionCheck: Promise<boolean> = next
      ? checkPermission('location').then(allowed =>
          allowed ? Promise.resolve(true) : requestPermission('location'),
        )
      : Promise.resolve(true);
    permissionCheck
      .then(isGranted => {
        if (!isGranted) {
          setPendingTrackLocation(null);
          setIsLocationBlocked(getPlatform() === CONST.PLATFORM.WEB);
          return undefined;
        }
        return Preferences.updatePreferences({
          track_location_during_sessions: next,
        });
      })
      .catch(error => {
        // The phone couldn't ask for the permission.
        setPendingTrackLocation(null);
        const errorMessage = error instanceof Error ? error.message : '';
        showAlert(translate('privacyScreen.error.save'), errorMessage);
      })
      .finally(() => setSavingTrackLocation(false));
  };

  const onConfirmPurge = () => {
    SessionLocations.purgeAll();
    setShowPurgeConfirmModal(false);
  };

  // "Your location history has been cleared." is for this visit only.
  // Forgotten on the way in too: the answer can arrive after the screen is left.
  useEffect(() => {
    SessionLocations.forgetPurgeConfirmation();
    return () => {
      SessionLocations.forgetPurgeConfirmation();
    };
  }, []);

  // Whether the user has switched suggestions off comes with the answer to who to
  // suggest, and Home doesn't always ask: not on a new phone before the first
  // session, and not while this one holds "off". So it's asked here, once a visit.
  const areSuggestionsLoaded = friendSuggestionsMeta.status === 'loaded';
  const hasSuggestionsAnswer = !!friendSuggestions?.fetched_at;
  const hasCheckedSuggestionsRef = useRef(false);
  useEffect(() => {
    if (
      !areSuggestionsEnabled ||
      !areSuggestionsLoaded ||
      isOffline ||
      hasCheckedSuggestionsRef.current
    ) {
      return;
    }
    hasCheckedSuggestionsRef.current = true;
    if (hasSuggestionsAnswer && !areSuggestionsOff) {
      return;
    }
    FriendSuggestions.readFriendSuggestions(hasSuggestionsAnswer);
  }, [
    areSuggestionsEnabled,
    areSuggestionsLoaded,
    areSuggestionsOff,
    hasSuggestionsAnswer,
    isOffline,
  ]);

  // Match PreferencesScreen: the system back press goes back through the
  // app's navigation stack rather than the OS default.
  useEffect(() => {
    // BackHandler is native-only; on web it warns and no-ops, so skip it.
    if (getPlatform() === CONST.PLATFORM.WEB) {
      return;
    }
    const backAction = () => {
      Navigation.goBack();
      return true;
    };
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      backAction,
    );
    return () => {
      subscription.remove();
    };
  }, []);

  return (
    <ScreenWrapper testID={PrivacyScreen.displayName}>
      <HeaderWithBackButton
        title={translate('privacyScreen.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <ScrollView contentContainerStyle={[styles.w100]}>
        <Section
          title={translate('privacyScreen.friendsVisibilitySection.title')}
          titleStyles={styles.textStrong}
          isCentralPane
          childrenStyles={styles.pt3}>
          <View style={styles.sectionMenuItemTopDescription}>
            {isFeedEnabled ? (
              <View style={styles.mb5}>
                <Text style={[styles.textNormal, styles.textStrong]}>
                  {translate('sessionVisibilityChoice.question')}
                </Text>
                <Text style={[styles.textMicroSupporting, styles.mt1]}>
                  {translate('privacyScreen.newSessionVisibility.description')}
                </Text>
                <SessionVisibilityChoice
                  value={displayDefaultVisibility}
                  onChange={onChangeDefaultVisibility}
                  accessibilityLabel={translate(
                    'sessionVisibilityChoice.question',
                  )}
                  style={styles.mt3}
                />
              </View>
            ) : null}
            <OfflineWithFeedback
              pendingAction={privacyMetadata?.hideFromAll?.pendingAction}
              errors={privacyMetadata?.hideFromAll?.errors}
              onClose={Privacy.clearHideFromAllError}
              style={styles.mb4}>
              <View
                style={[
                  styles.flexRow,
                  styles.alignItemsCenter,
                  styles.justifyContentBetween,
                ]}>
                <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                  <Text style={[styles.textNormal, styles.textStrong]}>
                    {translate('privacyScreen.hideFromAllFriends.label')}
                  </Text>
                  <Text style={[styles.textMicroSupporting, styles.mt1]}>
                    {translate('privacyScreen.hideFromAllFriends.description')}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel={translate(
                    'privacyScreen.hideFromAllFriends.label',
                  )}
                  isOn={isHiddenFromAll}
                  onToggle={onToggleHideFromAll}
                />
              </View>
            </OfflineWithFeedback>
            {areSuggestionsEnabled ? (
              <>
                <OfflineWithFeedback
                  pendingAction={
                    privacyMetadata?.friendSuggestions?.pendingAction
                  }
                  errors={privacyMetadata?.friendSuggestions?.errors}
                  onClose={Privacy.clearFriendSuggestionsError}
                  style={styles.mb4}>
                  <View
                    style={[
                      styles.flexRow,
                      styles.alignItemsCenter,
                      styles.justifyContentBetween,
                    ]}>
                    <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                      <Text style={[styles.textNormal, styles.textStrong]}>
                        {translate('friendSuggestions.showMe.label')}
                      </Text>
                      <Text style={[styles.textMicroSupporting, styles.mt1]}>
                        {translate('friendSuggestions.showMe.description')}
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel={translate(
                        'friendSuggestions.showMe.label',
                      )}
                      isOn={areSuggestionsShown}
                      onToggle={onToggleSuggestions}
                    />
                  </View>
                </OfflineWithFeedback>
                <OfflineWithFeedback
                  pendingAction={
                    privacyMetadata?.hideFromSuggestions?.pendingAction
                  }
                  errors={privacyMetadata?.hideFromSuggestions?.errors}
                  onClose={Privacy.clearHideFromSuggestionsError}
                  style={styles.mb4}>
                  <View
                    style={[
                      styles.flexRow,
                      styles.alignItemsCenter,
                      styles.justifyContentBetween,
                    ]}>
                    <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                      <Text style={[styles.textNormal, styles.textStrong]}>
                        {translate('friendSuggestions.suggestMe.label')}
                      </Text>
                      <Text style={[styles.textMicroSupporting, styles.mt1]}>
                        {translate('friendSuggestions.suggestMe.description')}
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel={translate(
                        'friendSuggestions.suggestMe.label',
                      )}
                      isOn={isSuggestedToOthers}
                      onToggle={onToggleSuggestedToOthers}
                    />
                  </View>
                </OfflineWithFeedback>
              </>
            ) : null}
          </View>
        </Section>
        <Section
          title={translate('privacyScreen.blockingSection.title')}
          titleStyles={styles.textStrong}
          isCentralPane
          childrenStyles={styles.pt3}>
          <MenuItem
            title={translate('privacyScreen.blockedUsers.label')}
            description={translate('privacyScreen.blockedUsers.description')}
            wrapperStyle={styles.sectionMenuItemTopDescription}
            shouldShowRightIcon
            onPress={() =>
              Navigation.navigate(ROUTES.SETTINGS_PRIVACY_BLOCKED_USERS)
            }
          />
        </Section>
        <Section
          title={translate('privacyScreen.diagnosticsSection.title')}
          titleStyles={styles.textStrong}
          isCentralPane
          childrenStyles={styles.pt3}>
          <View style={styles.sectionMenuItemTopDescription}>
            <View
              style={[
                styles.flexRow,
                styles.alignItemsCenter,
                styles.justifyContentBetween,
                styles.mb4,
              ]}>
              <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                <Text style={[styles.textNormal, styles.textStrong]}>
                  {translate('privacyScreen.crashReporting.label')}
                </Text>
                <Text style={[styles.textMicroSupporting, styles.mt1]}>
                  {translate('privacyScreen.crashReporting.description')}
                </Text>
              </View>
              <Switch
                accessibilityLabel={translate(
                  'privacyScreen.crashReporting.label',
                )}
                isOn={isCrashReportingEnabled}
                onToggle={onToggleCrashReporting}
              />
            </View>
            {areProductEventsEnabled ? (
              <OfflineWithFeedback
                pendingAction={privacyMetadata?.usageData?.pendingAction}
                errors={privacyMetadata?.usageData?.errors}
                onClose={Privacy.clearUsageDataError}
                style={styles.mb4}>
                <View
                  style={[
                    styles.flexRow,
                    styles.alignItemsCenter,
                    styles.justifyContentBetween,
                  ]}>
                  <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                    <Text style={[styles.textNormal, styles.textStrong]}>
                      {translate('privacyScreen.usageData.label')}
                    </Text>
                    <Text style={[styles.textMicroSupporting, styles.mt1]}>
                      {translate('privacyScreen.usageData.description')}
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel={translate(
                      'privacyScreen.usageData.label',
                    )}
                    isOn={isUsageDataEnabled}
                    onToggle={onToggleUsageData}
                  />
                </View>
              </OfflineWithFeedback>
            ) : null}
          </View>
        </Section>
        <Section
          title={translate('privacyScreen.locationSection.title')}
          titleStyles={styles.textStrong}
          isCentralPane
          childrenStyles={styles.pt3}>
          {isNearbyFriendsAvailable ? (
            <MenuItem
              title={translate('nearbyFriends.title')}
              description={translate('privacyScreen.nearbyFriends.description')}
              subtitle={
                isNearbyFriendsReady
                  ? translate(
                      isNearbyFriendsOn
                        ? 'privacyScreen.nearbyFriends.on'
                        : 'privacyScreen.nearbyFriends.off',
                    )
                  : undefined
              }
              wrapperStyle={[styles.sectionMenuItemTopDescription, styles.mb4]}
              shouldShowRightIcon
              onPress={() =>
                Navigation.navigate(ROUTES.SETTINGS_PRIVACY_NEARBY_FRIENDS)
              }
            />
          ) : null}
          <View style={styles.sectionMenuItemTopDescription}>
            <View
              style={[
                styles.flexRow,
                styles.alignItemsCenter,
                styles.justifyContentBetween,
                styles.mb4,
              ]}>
              <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                <Text style={[styles.textNormal, styles.textStrong]}>
                  {translate('privacyScreen.trackLocationDuringSessions.label')}
                </Text>
                <Text style={[styles.textMicroSupporting, styles.mt1]}>
                  {translate(
                    'privacyScreen.trackLocationDuringSessions.description',
                  )}
                </Text>
              </View>
              <Switch
                accessibilityLabel={translate(
                  'privacyScreen.trackLocationDuringSessions.label',
                )}
                isOn={displayTrackLocation}
                onToggle={onToggleTrackLocation}
              />
            </View>
            {isLocationBlocked ? (
              <ErrorMessageRow
                errors={{
                  permission: translate(
                    'privacyScreen.trackLocationDuringSessions.permissionBlocked',
                  ),
                }}
                errorRowStyles={styles.mb4}
                onClose={() => setIsLocationBlocked(false)}
              />
            ) : null}
            <OfflineWithFeedback
              pendingAction={purge?.pendingAction}
              errors={purge?.errors}
              onClose={SessionLocations.clearPurgeError}
              style={styles.mb4}>
              <View
                style={[
                  styles.flexRow,
                  styles.alignItemsCenter,
                  styles.justifyContentBetween,
                ]}>
                <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                  <Text style={[styles.textNormal, styles.textStrong]}>
                    {translate('privacyScreen.clearLocationHistory.label')}
                  </Text>
                  <Text style={[styles.textMicroSupporting, styles.mt1]}>
                    {translate(
                      'privacyScreen.clearLocationHistory.description',
                    )}
                  </Text>
                  {purgeStatus ? (
                    <Text style={[styles.textMicro, styles.mt1]}>
                      {purgeStatus}
                    </Text>
                  ) : null}
                </View>
                <Button
                  small
                  danger
                  text={translate('privacyScreen.clearLocationHistory.button')}
                  onPress={() => setShowPurgeConfirmModal(true)}
                />
              </View>
            </OfflineWithFeedback>
          </View>
        </Section>
        <Section
          title={translate('privacyScreen.communicationsSection.title')}
          titleStyles={styles.textStrong}
          isCentralPane
          childrenStyles={styles.pt3}>
          <View style={styles.sectionMenuItemTopDescription}>
            <View
              style={[
                styles.flexRow,
                styles.alignItemsCenter,
                styles.justifyContentBetween,
                styles.mb4,
              ]}>
              <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
                <Text style={[styles.textNormal, styles.textStrong]}>
                  {translate('privacyScreen.emailMarketing.label')}
                </Text>
                <Text style={[styles.textMicroSupporting, styles.mt1]}>
                  {translate('privacyScreen.emailMarketing.description')}
                </Text>
              </View>
              <Switch
                accessibilityLabel={translate(
                  'privacyScreen.emailMarketing.label',
                )}
                isOn={isEmailMarketingEnabled}
                onToggle={onToggleEmailMarketing}
              />
            </View>
          </View>
        </Section>
        <Section
          title={translate('privacyScreen.accountSection.title')}
          titleStyles={styles.textStrong}
          isCentralPane
          childrenStyles={styles.pt3}>
          <MenuItem
            title={translate('privacyScreen.manageAccount.label')}
            description={translate('privacyScreen.manageAccount.description')}
            wrapperStyle={styles.sectionMenuItemTopDescription}
            shouldShowRightIcon
            onPress={() => Navigation.navigate(ROUTES.SETTINGS_MANAGE_ACCOUNT)}
          />
        </Section>
        <ConfirmModal
          danger
          title={translate('privacyScreen.clearLocationHistory.confirmTitle')}
          prompt={translate('privacyScreen.clearLocationHistory.confirmPrompt')}
          confirmText={translate(
            'privacyScreen.clearLocationHistory.confirmAction',
          )}
          cancelText={translate('common.cancel')}
          isVisible={showPurgeConfirmModal}
          onConfirm={onConfirmPurge}
          onCancel={() => setShowPurgeConfirmModal(false)}
        />
      </ScrollView>
    </ScreenWrapper>
  );
}

PrivacyScreen.displayName = 'Privacy Screen';
export default PrivacyScreen;
