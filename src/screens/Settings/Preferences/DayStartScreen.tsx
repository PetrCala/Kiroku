import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import DayBoundaryEffect from '@components/DayBoundary/DayBoundaryEffect';
import DayBoundaryPicker from '@components/DayBoundary/DayBoundaryPicker';
import DayBoundaryPreview from '@components/DayBoundary/DayBoundaryPreview';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import {getChosenDayStartHour} from '@libs/DayBoundary';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as DayBoundaryActions from '@userActions/DayBoundary';
import {getDefaultPreferences} from '@userActions/User';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DayStartHour} from '@src/types/onyx/Preferences';

const PREVIEW_HEIGHT = 220;

/** What the hour means, a short paragraph each. */
const EXPLANATIONS = ['sessions', 'today', 'stays'] as const;

function DayStartSettings() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const preferences = useCurrentUserPreferences();
  const storedSessions = useCurrentUserDrinkingSessions();
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const [isLoadingApp] = useOnyx(ONYXKEYS.IS_LOADING_APP);
  const [isUserDataHydrated] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);
  const ownHour = useOwnDayStartHour();
  const [chosenHour, setChosenHour] = useState<DayStartHour | null>(null);
  // Kept from the moment of saving, or the text would change to "Nothing
  // changes" while the screen is leaving.
  const [hourBeforeSaving, setHourBeforeSaving] = useState<DayStartHour | null>(
    null,
  );
  const hour = chosenHour ?? ownHour;

  // The calendar has the drinks of a running session from here too.
  const sessions =
    ongoingSession?.ongoing && ongoingSession.id
      ? {...storedSessions, [ongoingSession.id]: ongoingSession}
      : storedSessions;

  const onSave = () => {
    // Midnight is saved too when nothing was chosen yet: it's an answer, and the
    // popup on Home has nothing left to ask. Left as it was, it's one only after
    // this launch's `app/open`. Before that, the hour another device chose may not
    // be here yet, and this would write over it.
    const isAnswer =
      chosenHour !== null ||
      (isLoadingApp === false && isUserDataHydrated === true);
    if (isAnswer && hour !== getChosenDayStartHour(preferences)) {
      setHourBeforeSaving(ownHour);
      DayBoundaryActions.setDayStartHour(hour);
    }
    Navigation.goBack();
  };

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      testID={DayStartSettings.displayName}>
      <HeaderWithBackButton
        title={translate('dayBoundary.settings.title')}
        shouldShowBackButton
        onBackButtonPress={() => Navigation.goBack()}
        onCloseButtonPress={() => Navigation.dismissModal()}
      />
      <ScrollView style={[styles.flexGrow1, styles.mnw100]}>
        <View style={styles.mt2}>
          <DayBoundaryPreview
            sessions={sessions}
            preferences={preferences ?? getDefaultPreferences()}
            hour={hour}
            height={PREVIEW_HEIGHT}
          />
        </View>
        <View style={[styles.ph5, styles.pv4, styles.gap4]}>
          <View style={styles.gap3}>
            <DayBoundaryPicker hour={hour} onChange={setChosenHour} />
            <DayBoundaryEffect
              userID={auth.currentUser?.uid ?? ''}
              sessions={sessions}
              from={hourBeforeSaving ?? ownHour}
              to={hour}
            />
          </View>
          {EXPLANATIONS.map(name => (
            <View key={name}>
              <Text
                role={CONST.ROLE.HEADING}
                style={[
                  styles.introText,
                  styles.textStrong,
                  styles.textPlainColor,
                ]}>
                {translate(`dayBoundary.settings.${name}.title`)}
              </Text>
              <Text style={styles.introText}>
                {translate(`dayBoundary.settings.${name}.text`)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
      <BottomActionBar containerStyle={styles.p5}>
        <Button
          large
          success
          text={translate('common.save')}
          onPress={onSave}
          style={styles.bottomTabButton}
          testID="day-boundary-settings-save"
        />
      </BottomActionBar>
    </ScreenWrapper>
  );
}

/**
 * Settings > Preferences > Start of the day (docs/day-boundary.md): the hour the
 * user's day starts at, what it does to their sessions, and what it doesn't
 * touch. Behind `DAY_BOUNDARY`: with it off, the route shows the not-found view.
 */
function DayStartScreen() {
  const isEnabled = useFeatureFlag('DAY_BOUNDARY');
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return <DayStartSettings />;
}

DayStartSettings.displayName = 'DayStartScreen';
DayStartScreen.displayName = 'DayStartScreen';

export default DayStartScreen;
