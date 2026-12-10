import React, {useRef} from 'react';
import {View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import MenuItem from '@components/MenuItem';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Switch from '@components/Switch';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSingleExecution from '@hooks/useSingleExecution';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWaitForNavigation from '@hooks/useWaitForNavigation';
import useWindowDimensions from '@hooks/useWindowDimensions';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import {getSessionDisplayName} from '@libs/SessionName';
import {
  isSessionPrivate,
  visibilityFromIsPrivate,
} from '@libs/SessionVisibility';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

/** The sheet never covers more of the screen than this share of its height. */
const MAX_HEIGHT_RATIO = 0.8;

type SessionMenuSheetProps = {
  /** Whether the sheet is open */
  isVisible: boolean;

  /** Close the sheet */
  onClose: () => void;

  /** The session's id */
  sessionId: DrinkingSessionId;

  /** The session on screen */
  session: DrinkingSession;

  /** Whether the session's day can be changed (not while it is live) */
  shouldAllowDateChange: boolean;

  /** Whether the session's timezone can be changed (not while it runs) */
  shouldAllowTimezoneChange: boolean;

  /** What the destructive row reads: "Discard Session" or "Delete Session" */
  discardLabel: string;

  /** Called once the sheet has closed after the destructive row was pressed */
  onDiscardPress: () => void;
};

/** A row that opens the screen where one detail is edited. */
type LinkRow = {
  translationKey: TranslationPaths;
  value: string;
  route: Route;
};

/**
 * Everything about a session that is not a drink, behind the header's "...":
 * its name, note, day and times, who can see it, whether it ended in a
 * blackout, and the way to throw it away.
 *
 * These used to sit in the screen's scroll, under the drinks. They are set
 * once or twice a session at most, while drinks are logged all night, so they
 * wait here and the screen keeps to the drinks.
 */
function SessionMenuSheet({
  isVisible,
  onClose,
  sessionId,
  session,
  shouldAllowDateChange,
  shouldAllowTimezoneChange,
  discardLabel,
  onDiscardPress,
}: SessionMenuSheetProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {singleExecution} = useSingleExecution();
  const waitForNavigate = useWaitForNavigation();
  const {windowHeight} = useWindowDimensions();
  // A row opens its own screen on top of this one. The sheet steps aside
  // while the session screen is out of focus and is back, showing the new
  // value, on return.
  const isFocused = useIsFocused();
  // What to do once the sheet has finished closing. A confirm dialog opened
  // while this one is still animating out does not show on iOS.
  const afterHide = useRef<(() => void) | null>(null);

  const routeBackToThisScreen: Route = session.ongoing
    ? ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId)
    : ROUTES.DRINKING_SESSION_EDIT.getRoute(sessionId);

  const linkRows: LinkRow[] = [
    {
      translationKey: 'liveSessionScreen.name',
      value: getSessionDisplayName(session),
      route: ROUTES.DRINKING_SESSION_SESSION_NAME_SCREEN.getRoute(
        sessionId,
        routeBackToThisScreen,
      ),
    },
    {
      translationKey: 'liveSessionScreen.note',
      value: session.note ?? '',
      route: ROUTES.DRINKING_SESSION_SESSION_NOTE_SCREEN.getRoute(sessionId),
    },
  ];
  if (shouldAllowDateChange) {
    linkRows.push({
      translationKey: 'common.date',
      value: DateUtils.getLocalizedDay(session.start_time, session.timezone),
      route: ROUTES.DRINKING_SESSION_SESSION_DATE_SCREEN.getRoute(
        sessionId,
        routeBackToThisScreen,
      ),
    });
  }
  linkRows.push({
    translationKey: 'liveSessionScreen.sessionTimes',
    value: session.ongoing
      ? DateUtils.getLocalizedTime(session.start_time, session.timezone)
      : `${DateUtils.getLocalizedTime(
          session.start_time,
          session.timezone,
        )} - ${DateUtils.getLocalizedTime(session.end_time, session.timezone)}`,
    route: ROUTES.DRINKING_SESSION_SESSION_TIMES_SCREEN.getRoute(
      sessionId,
      routeBackToThisScreen,
    ),
  });
  if (shouldAllowTimezoneChange) {
    linkRows.push({
      translationKey: 'common.timezone',
      value: session.timezone ?? '',
      route:
        ROUTES.DRINKING_SESSION_SESSION_TIMEZONE_SCREEN.getRoute(sessionId),
    });
  }

  return (
    <Modal
      isVisible={isVisible ? isFocused : false}
      onClose={onClose}
      onModalHide={() => {
        const run = afterHide.current;
        afterHide.current = null;
        run?.();
      }}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      shouldUseGlassBackground>
      <View
        style={[
          styles.pt3,
          styles.pb5,
          {maxHeight: windowHeight * MAX_HEIGHT_RATIO},
        ]}
        testID="session-menu-sheet">
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.justifyContentBetween,
            styles.ph4,
            styles.mb1,
          ]}>
          <Text style={[styles.textHeadline, styles.flex1, styles.mr2]}>
            {translate('liveSessionScreen.sessionDetails')}
          </Text>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={onClose}
            style={styles.p2}>
            <Icon src={KirokuIcons.Close} fill={theme.icon} />
          </PressableWithFeedback>
        </View>
        <ScrollView contentContainerStyle={styles.ph2}>
          {linkRows.map(row => (
            <MenuItem
              key={row.translationKey}
              wrapperStyle={styles.sectionMenuItem}
              title={translate(row.translationKey)}
              titleStyle={styles.plainSectionTitle}
              description={row.value}
              numberOfLinesDescription={1}
              shouldShowRightIcon
              hoverAndPressStyle={styles.hoveredComponentBG}
              onPress={singleExecution(
                waitForNavigate(() => Navigation.navigate(row.route)),
              )}
              isPaneMenu
            />
          ))}
          {/* Private is one bit in the UI (RFC §4.2): off is `friends`, which
              is also what a session with no visibility means. */}
          <MenuItem
            wrapperStyle={styles.sectionMenuItem}
            title={translate('liveSessionScreen.private')}
            titleStyle={styles.plainSectionTitle}
            description={translate('liveSessionScreen.privateDescription')}
            disabled
            shouldGreyOutWhenDisabled={false}
            isPaneMenu
            shouldShowRightComponent
            rightComponent={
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
            }
          />
          <MenuItem
            wrapperStyle={styles.sectionMenuItem}
            title={translate('liveSessionScreen.blackout')}
            titleStyle={styles.plainSectionTitle}
            disabled
            shouldGreyOutWhenDisabled={false}
            isPaneMenu
            shouldShowRightComponent
            rightComponent={
              <Switch
                accessibilityLabel={translate(
                  'liveSessionScreen.blackoutSwitchLabel',
                )}
                isOn={!!session.blackout}
                onToggle={value => DS.updateBlackout(session, value)}
              />
            }
          />
          <MenuItem
            wrapperStyle={styles.sectionMenuItem}
            title={discardLabel}
            titleStyle={{...styles.plainSectionTitle, ...styles.textDanger}}
            hoverAndPressStyle={styles.hoveredComponentBG}
            onPress={() => {
              afterHide.current = onDiscardPress;
              onClose();
            }}
            isPaneMenu
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

SessionMenuSheet.displayName = 'SessionMenuSheet';

export default SessionMenuSheet;
export type {SessionMenuSheetProps};
