import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Icon from '@components/Icon';
import {convertUnitsToColors, sumSessionDrinksOfType} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import {resolvePalette} from '@libs/SessionColorPalettes';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import * as DS from '@userActions/DrinkingSession';
import * as SessionDelete from '@userActions/SessionDelete';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import openOwnSession from '@libs/openOwnSession';
import {getSessionDisplayName} from '@libs/SessionName';
import {isSharedSession} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import Button from '@components/Button';
import DeleteSessionCopyModal from '@components/SharedSession/DeleteSessionCopyModal';
import useDayStartHour from '@hooks/useDayStartHour';
import useIsLeavingSession from '@hooks/useIsLeavingSession';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import Text from '@components/Text';
import ONYXKEYS from '@src/ONYXKEYS';
import SwipeToRevealRow from '@components/SwipeToRevealRow';
import type {RevealedAction} from '@components/SwipeToRevealRow';
import type DrinkingSessionOverviewProps from './types';

function DrinkingSessionOverview({
  sessionId,
  session,
  readOnly = false,
  enableLongPressToEdit = false,
  onOpenMenu,
  preferences: preferencesProp,
  drinkProfile,
}: DrinkingSessionOverviewProps) {
  const ownPreferences = useCurrentUserPreferences();
  const preferences = preferencesProp ?? ownPreferences;
  const {translate} = useLocalize();
  const theme = useTheme();
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  // A shared session the user has just left still reads as running until the
  // server confirms it, and its live screen would only close again.
  const isLeaving = useIsLeavingSession(sessionId);
  const areSharedSessionsOn = useSharedSessionsEnabled();
  // Undefined until it's asked for the first time: a long history would
  // otherwise hold a closed question for every shared session in it.
  const [isDeleteConfirmVisible, setIsDeleteConfirmVisible] =
    useState<boolean>();
  // The owner's: these are a friend's sessions as well.
  const dayStartHour = useDayStartHour(preferences);
  // The row is under its day.
  const timeString = DSUtils.getLocalizedSessionStart(session, dayStartHour);
  const shouldDisplayTime = session.type === CONST.SESSION.TYPES.LIVE;

  const onSessionButtonPress = () =>
    openOwnSession(
      sessionId,
      isLeaving ? {...session, ongoing: false} : session,
      ongoingSession?.ongoing ? ongoingSession.id : undefined,
    );

  const onNavigateToEditSession = () => {
    (async () => {
      await DS.navigateToEditSessionScreen(sessionId, session);
    })();
  };

  // Calculate the session color
  const totalUnits = DSUtils.calculateTotalUnits(
    session,
    preferences?.drinks_to_units,
    true,
  );
  let sessionColor = convertUnitsToColors(
    totalUnits,
    preferences?.units_to_colors,
    preferences?.session_color_palette,
  );
  if (session.blackout === true) {
    sessionColor = resolvePalette(preferences?.session_color_palette).black;
  }

  const sessionName = getSessionDisplayName(session, dayStartHour);
  const placeInList = [styles.mh1, styles.mb2];
  const rowStyle = [
    styles.sessionRow,
    StyleUtils.getColorAccentRowStyle(sessionColor),
  ];

  // Per-drink-type counts (non-zero only), shown as a compact icon + count row
  // so the tile surfaces what the session actually contained at a glance. The
  // types run in the viewer's own order for a session starting at this hour,
  // the same order the live card's quick-add row and the detail page use.
  const rankedKeys = rankDrinkKeys(drinkProfile, session);
  const drinkBreakdown = DrinkData.map(({key, icon}) => ({
    key,
    icon,
    count: sumSessionDrinksOfType(session, key),
  }))
    .filter(({count}) => count > 0)
    .sort((a, b) => rankedKeys.indexOf(a.key) - rankedKeys.indexOf(b.key));

  const sessionDetails = (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.justifyContentBetween,
        styles.flex1,
      ]}>
      {/* Left: name, units + (live) time */}
      <View style={[styles.flexColumn, styles.flexShrink1]}>
        <Text style={[styles.textNormal, styles.textStrong]} numberOfLines={1}>
          {sessionName}
        </Text>
        <Text style={[styles.textMicroSupporting, styles.mt1]}>
          {translate('common.units')}: {totalUnits}
          {shouldDisplayTime ? ` · ${timeString}` : ''}
        </Text>
      </View>
      {/* Right: per-drink-type breakdown as compact icon-over-count columns */}
      {drinkBreakdown.length > 0 && (
        <View
          style={[styles.flexRow, styles.alignItemsCenter, styles.flexWrap]}>
          {drinkBreakdown.map(({key, icon, count}) => (
            <View key={key} style={[styles.alignItemsCenter, styles.ml3]}>
              <Icon
                src={icon}
                fill={theme.textSupporting}
                width={18}
                height={18}
              />
              <Text style={[styles.textMicroSupporting, styles.mt1]}>
                {count}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  if (readOnly) {
    return <View style={[rowStyle, placeInList]}>{sessionDetails}</View>;
  }

  // A running session is ended on its own screen, which the row and its button
  // open. Anything else can be edited or deleted right here.
  const isOngoing = !!session.ongoing;
  const hasMenu = !!onOpenMenu && !isOngoing;
  // Deleting a shared session asks first, since it changes more than the user's
  // own history. With shared sessions off there is no deleting one.
  const isShared = isSharedSession(session);
  const actions: RevealedAction[] = [
    {
      name: 'edit',
      label: translate('common.edit'),
      icon: KirokuIcons.Edit,
      backgroundColor: theme.buttonDefaultBG,
      color: theme.text,
      onPress: onNavigateToEditSession,
      testID: `session-row-${sessionId}-swipe-edit`,
    },
  ];
  if (!isShared || areSharedSessionsOn) {
    actions.push({
      name: 'delete',
      label: translate('common.delete'),
      icon: KirokuIcons.Delete,
      backgroundColor: theme.danger,
      color: theme.textOnBrand,
      onPress: isShared
        ? () => setIsDeleteConfirmVisible(true)
        : () => SessionDelete.holdSessionDelete(sessionId, session),
      testID: `session-row-${sessionId}-swipe-delete`,
    });
  }

  return (
    <>
      <SwipeToRevealRow
        rowID={sessionId}
        accessibilityLabel={[
          sessionName,
          `${totalUnits} ${translate('sessionNumbers.units', {unitCount: totalUnits})}`,
          shouldDisplayTime && timeString,
        ]
          .filter(Boolean)
          .join(', ')}
        onPress={onSessionButtonPress}
        // The heavy-impact haptic fires from GenericPressable.
        onLongPress={
          enableLongPressToEdit && !isOngoing
            ? onNavigateToEditSession
            : undefined
        }
        actions={hasMenu ? actions : []}
        onMenuPress={
          hasMenu ? () => onOpenMenu({sessionId, session}) : undefined
        }
        menuLabel={translate('sessionMenu.openFor', {sessionName})}
        style={[rowStyle, hasMenu && styles.sessionRowWithMenu]}
        containerStyle={placeInList}
        testID={`session-row-${sessionId}`}>
        {sessionDetails}
        {isOngoing && !isLeaving ? (
          <Button
            danger
            style={styles.ml2}
            onPress={onSessionButtonPress}
            text={translate('dayOverviewScreen.ongoing')}
          />
        ) : null}
      </SwipeToRevealRow>
      {/* Beside the row and not in it: a tap in the question would count as one
        on the row. */}
      {isDeleteConfirmVisible !== undefined ? (
        <DeleteSessionCopyModal
          sessionId={sessionId}
          session={session}
          isVisible={isDeleteConfirmVisible}
          onClose={() => setIsDeleteConfirmVisible(false)}
        />
      ) : null}
    </>
  );
}

export default DrinkingSessionOverview;
