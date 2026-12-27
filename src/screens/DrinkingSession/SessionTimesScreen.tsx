import React, {useState} from 'react';
import {View} from 'react-native';
import type {StackScreenProps} from '@react-navigation/stack';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FormHelpMessage from '@components/FormHelpMessage';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import Text from '@components/Text';
import TimeOfDayInput from '@components/TimeOfDayInput';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import Navigation from '@libs/Navigation/Navigation';
import {getTimeLabel, placeEndTime, placeStartTime} from '@libs/TimeOfDayUtils';
import {getDay, getTimeOfDay} from '@libs/ZonedTime';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type SCREENS from '@src/SCREENS';

type SessionTimesScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SESSION_TIMES_SCREEN
>;

/**
 * Set a session's start and end time of day.
 *
 * Until Sessions v2 the only thing editable about a session's timing was its
 * DATE, shifted a whole day at a time (`SessionDateScreen`), so a session that
 * started half an hour before the user opened the app stayed wrong forever.
 * Both times here are absolute, which is what makes the `set_times` op they
 * produce safe to replay.
 *
 * The day follows from the time (`TimeOfDayUtils`), and is shown where it isn't
 * the session's own. A running session has no end yet, so only its start is
 * here. The hour and minute are read and written in the SESSION's timezone, so
 * the numbers shown are the ones on the session rather than converted ones.
 */
function SessionTimesScreen({route}: SessionTimesScreenProps) {
  const {sessionId, backTo} = route.params;
  const {translate, preferredLocale} = useLocalize();
  const styles = useThemeStyles();
  const dayStartHour = useOwnDayStartHour();
  const session = DSUtils.getDrinkingSessionData(sessionId);
  const isOngoing = !!session?.ongoing;
  const timezone = DSUtils.getSessionTimezone(session);

  const [startTime, setStartTime] = useState(session?.start_time ?? 0);
  const [endTime, setEndTime] = useState(session?.end_time ?? startTime);
  // A session entered for a day comes in without hours. Its end goes along with
  // the start until the user gives it one.
  const isLive = session?.type === CONST.SESSION.TYPES.LIVE;
  const [hasOwnEnd, setHasOwnEnd] = useState(isLive || endTime !== startTime);

  const isInvalid = !isOngoing && endTime < startTime;

  const changeStartTime = (newStartTime: number) => {
    setStartTime(newStartTime);
    if (!session) {
      return;
    }
    if (!hasOwnEnd) {
      setEndTime(newStartTime);
      return;
    }
    // The end keeps its clock time, on the day that comes after the new start.
    setEndTime(
      placeEndTime(
        getTimeOfDay(endTime, timezone),
        newStartTime,
        session,
        timezone,
      ),
    );
  };

  const changeEndTime = (newEndTime: number, isTakenBack?: boolean) => {
    setHasOwnEnd(!isTakenBack || isLive || newEndTime !== startTime);
    setEndTime(newEndTime);
  };

  const onGoBack = () => {
    if (backTo) {
      Navigation.goBack(backTo);
      return;
    }
    Navigation.goBack();
  };

  const onConfirm = () => {
    if (isInvalid) {
      return;
    }
    DS.setSessionTimes(sessionId, startTime, isOngoing ? undefined : endTime);
    onGoBack();
  };

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      testID={SessionTimesScreen.displayName}>
      <HeaderWithBackButton
        title={translate('sessionTimesScreen.title')}
        onBackButtonPress={onGoBack}
      />
      <View style={[styles.flex1, styles.ph5]}>
        {!session ? (
          <Text style={styles.mb3}>
            {translate('sessionTimesScreen.error.load')}
          </Text>
        ) : (
          <>
            <Text style={styles.mb3}>
              {translate(
                isOngoing
                  ? 'sessionTimesScreen.promptOngoing'
                  : 'sessionTimesScreen.prompt',
              )}
            </Text>
            <TimeOfDayInput
              value={startTime}
              timezone={timezone}
              placeTime={time => placeStartTime(time, session, timezone)}
              onChange={changeStartTime}
              label={getTimeLabel(
                translate('sessionTimesScreen.start'),
                startTime,
                timezone,
                DSUtils.getSessionDay(session, dayStartHour),
                {translate, preferredLocale},
              )}
              testIDPrefix="session-start-time"
            />
            {!isOngoing && (
              <TimeOfDayInput
                value={endTime}
                timezone={timezone}
                placeTime={time =>
                  placeEndTime(time, startTime, session, timezone)
                }
                onChange={changeEndTime}
                label={getTimeLabel(
                  translate('sessionTimesScreen.end'),
                  endTime,
                  timezone,
                  getDay(startTime, timezone),
                  {translate, preferredLocale},
                )}
                testIDPrefix="session-end-time"
              />
            )}
            {!!isInvalid && (
              <FormHelpMessage
                message={translate('sessionTimesScreen.error.endBeforeStart')}
              />
            )}
          </>
        )}
      </View>
      <BottomActionBar>
        <Button
          large
          success
          isDisabled={!session || isInvalid}
          text={translate('common.save')}
          onPress={onConfirm}
          style={styles.bottomTabButton}
        />
      </BottomActionBar>
    </ScreenWrapper>
  );
}

SessionTimesScreen.displayName = 'SessionTimesScreen';
export default SessionTimesScreen;
