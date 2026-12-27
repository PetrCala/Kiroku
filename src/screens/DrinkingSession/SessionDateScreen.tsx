import React, {useState} from 'react';
import {View} from 'react-native';
import showAlert from '@components/Alert';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import Calendar from '@components/DateSelectorModal/Calendar';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNow from '@hooks/useNow';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import {dateStringToDate, formatDate} from '@libs/DataHandling';
import Navigation from '@libs/Navigation/Navigation';
import {getLastDayToMoveTo} from '@libs/SessionDay';
import {getDay} from '@libs/ZonedTime';
import ONYXKEYS from '@src/ONYXKEYS';
import type {StackScreenProps} from '@react-navigation/stack';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';
import {useFirebase} from '@context/global/FirebaseContext';
import * as DS from '@userActions/DrinkingSession';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {TranslationPaths} from '@src/languages/types';
import {useOnyx} from 'react-native-onyx';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';

type SessionDateScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SESSION_DATE_SCREEN
>;

function SesssionDateScreen({route}: SessionDateScreenProps) {
  const {sessionId, backTo} = route.params;
  const {auth} = useFirebase();
  const user = auth.currentUser;
  const [isBeingCreated] = useOnyx(ONYXKEYS.IS_CREATING_NEW_SESSION);
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const session = DSUtils.getDrinkingSessionData(sessionId);
  const now = useNow(true);
  const dayStartHour = useOwnDayStartHour();
  // Where the session is, which can be a day ahead of this device or behind it.
  const timezone = DSUtils.getSessionTimezone(session);
  const today = getDay(now, timezone, dayStartHour);
  // Half a session, with no start yet, has no day.
  const sessionDay = session?.start_time
    ? DSUtils.getSessionDay(session, dayStartHour)
    : today;
  const [selectedDay, setSelectedDay] = useState(sessionDay);
  const lastDay = session?.start_time
    ? getLastDayToMoveTo(session, timezone, now, dayStartHour)
    : today;
  // A session keeps its own day even when that's after today, as it can be once
  // its timezone was changed to one further west.
  const maxDay = sessionDay > lastDay ? sessionDay : lastDay;

  const confirmTextKey: TranslationPaths = isBeingCreated
    ? 'common.confirm'
    : 'common.save';

  const onGoBack = () => {
    (async () => {
      if (isBeingCreated) {
        await DS.setIsCreatingNewSession(false);
      }
      if (backTo) {
        if (backTo === ROUTES.HOME) {
          // Cancelling the create flow: dismiss the whole modal in one slide
          // rather than navigating to a bottom-tab route, which forward-pushes
          // and bounces.
          Navigation.dismissModal();
        } else {
          Navigation.goBack(backTo as Route);
        }
        return;
      }
      Navigation.goBack();
    })();
  };

  const onConfirm = () => {
    (async () => {
      if (!user || !session?.start_time) {
        showAlert(translate('sessionDateScreen.error.load'));
        return;
      }
      await DS.updateSessionDate(sessionId, session, selectedDay);
      if (isBeingCreated) {
        await DS.setIsCreatingNewSession(false);
        DS.navigateToEditSessionScreen(sessionId, undefined, ROUTES.HOME);
      } else {
        onGoBack();
      }
    })();
  };

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      testID={SesssionDateScreen.displayName}>
      <HeaderWithBackButton
        title={translate('sessionDateScreen.title')}
        onBackButtonPress={onGoBack}
      />
      <View style={[styles.flex1, styles.ph5]}>
        <Text style={[styles.mb3]}>
          {translate('sessionDateScreen.prompt')}
        </Text>
        <Calendar
          mode="single"
          initialDate={dateStringToDate(selectedDay)}
          maxDate={dateStringToDate(maxDay)}
          onChangeSingle={date => setSelectedDay(formatDate(date))}
        />
      </View>
      <BottomActionBar>
        <Button
          large
          success
          text={translate(confirmTextKey)}
          onPress={onConfirm}
          style={styles.bottomTabButton}
        />
      </BottomActionBar>
    </ScreenWrapper>
  );
}

SesssionDateScreen.displayName = 'SesssionDateScreen';
export default SesssionDateScreen;
