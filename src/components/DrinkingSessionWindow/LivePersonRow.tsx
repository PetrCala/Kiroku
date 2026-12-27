import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import JoinedStateLabel from '@components/JoinedSession/JoinedStateLabel';
import ProfileImage from '@components/ProfileImage';
import SessionNumberScale from '@components/SessionNumberBlock/SessionNumberScale';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DrinkData from '@libs/DrinkData';
import CONST from '@src/CONST';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {LivePerson} from './livePeople';

const DRINK_ICON_SIZE = 14;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 11;
/** More kinds than this would leave no room for the name. */
const MAX_DRINK_KINDS = 3;

type LivePersonRowProps = {
  person: LivePerson;

  /** Their first name: the line has their state and their drinks as well */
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
            isLive={row.isLive}
            endedAt={row.endedAt}
            statedAsOf={statedAsOf}
          />
        </View>
        {!!numbers && (
          <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
            {numbers.drinkCounts
              .slice(0, MAX_DRINK_KINDS)
              .map(({key, count}) => {
                const icon = DrinkData.find(drink => drink.key === key)?.icon;
                const size =
                  key === CONST.DRINKS.KEYS.SMALL_BEER
                    ? DRINK_ICON_SIZE_SMALL
                    : DRINK_ICON_SIZE;
                return (
                  <View key={key} style={styles.livePersonDrink}>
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
