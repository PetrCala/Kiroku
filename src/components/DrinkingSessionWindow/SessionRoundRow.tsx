import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import DrinkData from '@libs/DrinkData';
import {getServingLabelParams} from '@libs/SessionCapture';
import {getEntryServing, hasCustomServing} from '@libs/SessionEntries';
import {
  getMemberName,
  getRoundTargetIDs,
  getUnclaimedCount,
} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import SwipeToRemoveRow from './SwipeToRemoveRow';

const ROW_ICON_SIZE = 22;
const ROW_ICON_SIZE_SMALL = 18;
const CHEVRON_SIZE = 16;
/** How many faces a round shows; the count beside the drink says the rest. */
const MAX_FACES = 3;
/** How far the faces overlap: three of them take the room of two. */
const FACE_OVERLAP = 6;

type SessionRoundRowProps = {
  /** The round the row stands for */
  round: SessionRound;

  /** The shared session it was logged in, for the people's names and faces */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** The timezone the round's time is shown in: the session's */
  timezone: SelectedTimezone;

  /** Called when the row is tapped */
  onPress: () => void;

  /** Called once the row has been swiped away. Only the user's own rounds can be. */
  onRemove?: () => void;

  /** Whether to draw attention to the row as it appears (a round just logged) */
  shouldFlash?: boolean;

  /** Test id of the row */
  testID: string;
};

/**
 * A round as one row of the session's drinks: what it was, how many, who
 * logged it, and the first few faces it was for. However many people were at
 * the table, a round takes the room of one drink, and swiping it away takes
 * all of it.
 */
function SessionRoundRow({
  round,
  sharedSession,
  userID,
  timezone,
  onPress,
  onRemove,
  shouldFlash = false,
  testID,
}: SessionRoundRowProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();

  const {drink} = round;
  const drinkName = translate(findDrinkNameTranslationKey(drink.key));
  const time = DateUtils.getLocalizedTime(drink.ts, timezone);
  const serving = getEntryServing(drink);
  const icon = DrinkData.find(item => item.key === drink.key)?.icon;
  const iconSize =
    drink.key === CONST.DRINKS.KEYS.SMALL_BEER
      ? ROW_ICON_SIZE_SMALL
      : ROW_ICON_SIZE;
  const unclaimedCount = getUnclaimedCount(round);
  const details = [
    drink.author_uid === userID
      ? translate('sharedSessionTable.yourRound')
      : translate('sharedSessionTable.roundBy', {
          displayName:
            getMemberName(sharedSession, drink.author_uid) ??
            translate('sharedSessionLive.drinkOwner.someone'),
        }),
    unclaimedCount > 0
      ? translate('sharedSessionTable.unclaimedCount', {count: unclaimedCount})
      : null,
    serving && hasCustomServing(drink)
      ? translate('liveSessionScreen.serving', getServingLabelParams(serving))
      : null,
  ].filter((detail): detail is string => !!detail);
  const multiplier = translate('liveSessionScreen.entryMultiplier', {
    count: round.count,
  });
  const accessibilityLabel = [
    `${translate('liveSessionScreen.entryLabel', {drink: drinkName, time})} ${multiplier}`,
    ...details,
  ].join(', ');
  const faces = getRoundTargetIDs(round, userID).slice(0, MAX_FACES);

  const content = (
    <>
      <Text style={styles.sessionDrinkRowTime}>{time}</Text>
      <View style={styles.sessionDrinkRowIcon}>
        {!!icon && (
          <Icon
            fill={theme.text}
            src={icon}
            height={iconSize}
            width={iconSize}
          />
        )}
      </View>
      <View style={styles.flex1}>
        <Text style={styles.sessionDrinkRowName} numberOfLines={1}>
          {`${drinkName} ${multiplier}`}
        </Text>
        <Text
          testID={`details-${testID}`}
          style={styles.sessionDrinkRowDetail}
          numberOfLines={1}>
          {details.join(' · ')}
        </Text>
      </View>
      <View style={[styles.flexRow, styles.alignItemsCenter]}>
        {faces.map((faceID, index) => (
          <View
            key={faceID}
            style={StyleUtils.getOverlappingItemStyle(
              index,
              MAX_FACES,
              FACE_OVERLAP,
            )}>
            <ProfileImage
              photoUrl={sharedSession?.member_profiles?.[faceID]?.photo_url}
              style={styles.sessionDrinkRowAvatar}
            />
          </View>
        ))}
      </View>
      <Icon
        src={KirokuIcons.ArrowRight}
        fill={theme.icon}
        width={CHEVRON_SIZE}
        height={CHEVRON_SIZE}
      />
    </>
  );

  if (!onRemove) {
    return (
      <PressableWithFeedback
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onPress}
        style={styles.sessionDrinkRow}
        testID={testID}>
        {content}
      </PressableWithFeedback>
    );
  }

  return (
    <SwipeToRemoveRow
      accessibilityLabel={accessibilityLabel}
      removeLabel={translate('sharedSessionTable.removeRound')}
      onPress={onPress}
      onRemove={onRemove}
      shouldFlash={shouldFlash}
      style={styles.sessionDrinkRow}
      testID={testID}>
      {content}
    </SwipeToRemoveRow>
  );
}

SessionRoundRow.displayName = 'SessionRoundRow';

export default SessionRoundRow;
export type {SessionRoundRowProps};
