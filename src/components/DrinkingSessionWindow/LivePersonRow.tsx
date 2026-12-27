import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import getJoinedStateText from '@components/JoinedSession/getJoinedStateText';
import JoinedStateLabel from '@components/JoinedSession/JoinedStateLabel';
import ProfileImage from '@components/ProfileImage';
import SessionNumberScale from '@components/SessionNumberBlock/SessionNumberScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import DrinkData from '@libs/DrinkData';
import CONST from '@src/CONST';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import {getDrinkKindCount} from './livePeople';
import type {LivePerson} from './livePeople';

const DRINK_ICON_SIZE = 14;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 11;

type LivePersonRowProps = {
  person: LivePerson;

  /** Their first name, which goes before their drinks when there's little room */
  name: string;

  /** Whether the number may be an old one */
  isOld: boolean;

  /** From when it is, once that has to be said. `null` if nobody knows. */
  statedAsOf: Timestamp | null | undefined;

  /** Whether the strip is the card's bottom edge, and follows its corners */
  isAtBottom: boolean;
};

/**
 * One of the others on the live screen: a joint card's row (`JoinedFeedRow`) in
 * one line instead of two.
 */
function LivePersonRow({
  person: {row, numbers},
  name,
  isOld,
  statedAsOf,
  isAtBottom,
}: LivePersonRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {isLive, endedAt} = row;
  const drinkCounts = numbers?.drinkCounts ?? [];
  const kindCount = getDrinkKindCount({
    name,
    state: getJoinedStateText({isLive, endedAt, statedAsOf}, translate),
    hasLiveDot: isLive && statedAsOf === undefined,
    isAgeStated: isLive && statedAsOf !== undefined,
    counts: drinkCounts.map(({count}) => count),
    units: numbers?.units ?? 0,
    windowWidth,
  });

  return (
    <View
      style={styles.livePeopleLine}
      testID={`joined-live-row-${row.userID}`}>
      <View style={styles.livePeopleLineContent}>
        <ProfileImage photoUrl={row.photoURL} style={styles.avatarSmaller} />
        <View
          style={[
            styles.flex1,
            styles.flexRow,
            styles.alignItemsCenter,
            styles.gap2,
          ]}>
          <Text
            style={[styles.textNormal, styles.textStrong, styles.flexShrink1]}
            numberOfLines={1}>
            {name}
          </Text>
          <JoinedStateLabel
            isLive={isLive}
            endedAt={endedAt}
            statedAsOf={statedAsOf}
          />
        </View>
        {!!numbers && (
          <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
            {drinkCounts.slice(0, kindCount).map(({key, count}) => {
              const icon = DrinkData.find(drink => drink.key === key)?.icon;
              const size =
                key === CONST.DRINKS.KEYS.SMALL_BEER
                  ? DRINK_ICON_SIZE_SMALL
                  : DRINK_ICON_SIZE;
              return (
                <View
                  key={key}
                  style={styles.livePersonDrink}
                  testID="joined-live-drink">
                  {!!icon && (
                    <Icon
                      src={icon}
                      width={size}
                      height={size}
                      fill={theme.textSupporting}
                    />
                  )}
                  <Text style={styles.mutedTextLabel}>{count}</Text>
                </View>
              );
            })}
          </View>
        )}
        {!!numbers && (
          <Text
            style={[styles.livePersonUnits, isOld && styles.joinedOldUnits]}
            testID="session-number-units">
            {numbers.units}
          </Text>
        )}
      </View>
      {!!numbers && (
        <SessionNumberScale
          numbers={numbers}
          style={isOld ? styles.joinedOldScale : undefined}
          cardRadius={
            isAtBottom ? styles.livePeopleCard.borderRadius : undefined
          }
        />
      )}
    </View>
  );
}

LivePersonRow.displayName = 'LivePersonRow';

export default LivePersonRow;
