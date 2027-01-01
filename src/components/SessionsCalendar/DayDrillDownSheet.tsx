import {useEffect, useMemo} from 'react';
import {useIsFocused} from '@react-navigation/native';
import {FlatList, View} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import DeletedSessionBar from '@components/DeletedSessionBar';
import DrinkingSessionOverview from '@components/DrinkingSessionOverview';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Icon from '@components/Icon';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useDayStartHour from '@hooks/useDayStartHour';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import DateUtils from '@libs/DateUtils';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {formatDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';
import OwnDaySessions from './OwnDaySessions';

/** How much of the window the feed's cards may take. With a photo they're tall. */
const CARDS_MAX_HEIGHT_RATIO = 0.88;

type DayDrillDownSheetProps = {
  /** Whose sessions they are */
  userID: UserID;

  /** Whether the modal is visible */
  isVisible: boolean;

  /** Callback fired when the modal requests to close */
  onClose: () => void;

  /** The selected day, or null when no day is selected */
  date: DateString | null;

  /** The viewed user's drinking session data */
  drinkingSessionData: DrinkingSessionList | null | undefined;

  /** The viewed user's preferences, used for color/unit computation */
  preferences: Preferences;

  /** Whether these are the signed-in user's own sessions. Their own are the
   *  cards of the Home feed, which open and have a menu. Another user's are
   *  rows that open nothing. */
  canEdit: boolean;
};

function DayDrillDownSheet({
  userID,
  isVisible,
  onClose,
  date,
  drinkingSessionData,
  preferences,
  canEdit,
}: DayDrillDownSheetProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {windowHeight} = useWindowDimensions();
  const drinkProfile = useDrinkProfile();
  const dayStartHour = useDayStartHour(preferences);
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();

  // The server's copy of the running session has none of its drinks yet.
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const liveSession =
    canEdit && ongoingSession?.ongoing ? ongoingSession : undefined;

  const daySessions = useMemo(() => {
    if (!date) {
      return {};
    }
    const allSessions = liveSession?.id
      ? {...drinkingSessionData, [liveSession.id]: liveSession}
      : (drinkingSessionData ?? undefined);
    return DSUtils.getSingleDayDrinkingSessions(
      date,
      allSessions,
      dayStartHour,
    );
  }, [date, dayStartHour, drinkingSessionData, liveSession]);
  const sessions = Object.entries(daySessions).map(([sessionId, session]) => ({
    sessionId,
    session,
  }));

  const isFocused = useIsFocused();
  const hasSessions = sessions.length > 0;
  // `undefined` means the cached sessions are still resolving; only a resolved
  // (object or null) value with no sessions for this day counts as truly empty.
  const isSessionDataReady = drinkingSessionData !== undefined;

  // Clear the remembered date only when the user is back on the calendar
  // (focused) and the day has genuinely no sessions left — never during the
  // blurred edit round-trip or while the cache is mid-update. That keeps
  // deleting one of several sessions from wrongly dismissing the sheet, while
  // still dismissing it for a day whose last session was removed.
  useEffect(() => {
    if (isVisible && isFocused && isSessionDataReady && !hasSessions) {
      onClose();
    }
  }, [isVisible, isFocused, isSessionDataReady, hasSessions, onClose]);

  return (
    <Modal
      // Hide while the host screen is blurred (the user tapped through to a
      // session's summary/edit screen, which is presented over it in the RHP) so
      // the sheet doesn't float over the pushed screen, and reappears with live
      // data on return — unless the day has been emptied in the meantime.
      isVisible={isVisible && isFocused && hasSessions}
      onClose={onClose}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      shouldUseGlassBackground>
      {/* A modal is a window of its own on Android, where gestures need their
          own root. */}
      <GestureHandlerRootView
        style={[
          styles.pt3,
          styles.pb5,
          styles.drillDownSheet,
          canEdit &&
            StyleUtils.getMaximumHeight(windowHeight * CARDS_MAX_HEIGHT_RATIO),
        ]}>
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.justifyContentBetween,
            styles.ph4,
            styles.mb2,
          ]}>
          <Text style={[styles.textHeadline, styles.flex1, styles.mr2]}>
            {date
              ? formatDay(
                  date,
                  canEdit
                    ? translate('sessionMenu.dayWithYearFormat')
                    : CONST.DATE.SHORT_DATE_FORMAT,
                  DateUtils.getDateFnsLocale(preferredLocale),
                )
              : ''}
          </Text>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.p2]}>
            <Icon src={KirokuIcons.Close} fill={theme.icon} />
          </PressableWithFeedback>
        </View>
        {!hasSessions ? (
          <View style={[styles.flex1, styles.justifyContentCenter, styles.p5]}>
            <Text style={[styles.textSupporting, styles.textAlignCenter]}>
              {translate('dayOverviewScreen.noDrinkingSessions')}
            </Text>
          </View>
        ) : null}
        {/* docs/session-feed.md, 9 */}
        {hasSessions && canEdit ? (
          <OwnDaySessions
            userID={userID}
            sessions={daySessions}
            preferences={preferences}
          />
        ) : null}
        {hasSessions && !canEdit ? (
          <FlatList
            data={sessions}
            keyExtractor={item => String(item.sessionId)}
            renderItem={({item}) => (
              <DrinkingSessionOverview
                session={item.session}
                preferences={preferences}
                drinkProfile={drinkProfile}
              />
            )}
          />
        ) : null}
        <View style={[styles.ph4, styles.mt2]}>
          <Button large text={translate('common.close')} onPress={onClose} />
        </View>
      </GestureHandlerRootView>
      {/* In here: the sheet covers the app's own undo offer, and a second
          modal next to this one wouldn't open. */}
      <DeletedSessionBar style={styles.deletedSessionBarInSheet} />
    </Modal>
  );
}

DayDrillDownSheet.displayName = 'DayDrillDownSheet';

export default DayDrillDownSheet;
