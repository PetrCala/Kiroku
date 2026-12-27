import React from 'react';
import {View} from 'react-native';
import getJoinedStateText from '@components/JoinedSession/getJoinedStateText';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import variables from '@styles/variables';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import {getShortNames} from './livePeople';
import type {LivePerson} from './livePeople';

/** What of the screen's width isn't theirs: the card's margins and insets. */
const TAKEN_WIDTH = 48;

// How wide things in the line are, about. It's worked out and not measured, so
// that the line is right the first time it's drawn.
const NUMBER_GAP = 6;
const PERSON_GAP = 12;
const DIGIT_WIDTH = 9;
/** "+3" at the end */
const MORE_WIDTH = 26;
/** "as of 21:40", with the space before it */
const AGE_WIDTH = 100;

/** This many people have room for their first names as well. */
const MAX_NAMED = 3;

/** How many of them fit, the first ones first. */
function countFitting(people: LivePerson[], room: number): number {
  const widths = people.map(
    ({numbers}) =>
      variables.avatarSizeSmaller +
      (numbers ? NUMBER_GAP + String(numbers.units).length * DIGIT_WIDTH : 0) +
      PERSON_GAP,
  );
  const sum = (count: number) =>
    widths.slice(0, count).reduce((total, width) => total + width, 0);
  if (sum(people.length) - PERSON_GAP <= room) {
    return people.length;
  }
  let count = people.length - 1;
  while (count > 1 && sum(count) + MORE_WIDTH > room) {
    count -= 1;
  }
  return count;
}

type LivePeopleFacesProps = {
  /** In the order they have everywhere */
  people: LivePerson[];

  /** Whether the numbers may be old ones */
  isOld: boolean;

  /** From when they are, once that has to be said. `null` if nobody knows. */
  statedAsOf: Timestamp | null | undefined;

  /**
   * Whether nobody has a line of their own over this one. It then has first names
   * while there are few people, and says how old the numbers are.
   */
  isAlone: boolean;
};

/**
 * Whoever has no line of their own, in one line: a face each with the number
 * beside it. Who doesn't fit is counted, so the line never scrolls.
 */
function LivePeopleFaces({
  people,
  isOld,
  statedAsOf,
  isAlone,
}: LivePeopleFacesProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const hasAge = isAlone && typeof statedAsOf === 'number';
  const areNamed = isAlone && !hasAge && people.length <= MAX_NAMED;
  const room = windowWidth - TAKEN_WIDTH - (hasAge ? AGE_WIDTH : 0);
  const shown = areNamed ? people : people.slice(0, countFitting(people, room));
  const moreCount = people.length - shown.length;
  const names = getShortNames(people.map(({row}) => row.name));

  return (
    <View style={styles.livePeopleLine} testID="joined-live-faces">
      <View style={styles.livePeopleLineContent}>
        <View
          style={[
            styles.flex1,
            styles.flexRow,
            styles.alignItemsCenter,
            styles.gap3,
          ]}>
          {shown.map(({row, numbers}, index) => (
            <View
              key={row.userID}
              style={styles.livePersonFace}
              testID={`joined-live-face-${row.userID}`}>
              <View>
                <View style={!row.isLive && styles.livePersonFaceEnded}>
                  <ProfileImage
                    photoUrl={row.photoURL}
                    style={styles.avatarSmaller}
                  />
                </View>
                {!!row.isLive && statedAsOf === undefined && (
                  <View style={styles.livePersonFaceDot} />
                )}
              </View>
              {!!areNamed && (
                <Text
                  style={[
                    styles.textLabel,
                    styles.flexShrink1,
                    !row.isLive && styles.joinedOldUnits,
                  ]}
                  numberOfLines={1}>
                  {names[index]}
                </Text>
              )}
              {!!numbers && (
                <Text
                  style={[
                    styles.livePersonFaceUnits,
                    (isOld || !row.isLive) && styles.joinedOldUnits,
                  ]}>
                  {numbers.units}
                </Text>
              )}
            </View>
          ))}
          {moreCount > 0 && (
            <Text style={[styles.textLabel, styles.textStrong]}>
              {`+${moreCount}`}
            </Text>
          )}
        </View>
        {!!hasAge && (
          <Text
            style={[styles.mutedTextLabel, styles.flexShrink0]}
            numberOfLines={1}>
            {getJoinedStateText({isLive: true, statedAsOf}, translate)}
          </Text>
        )}
      </View>
    </View>
  );
}

LivePeopleFaces.displayName = 'LivePeopleFaces';

export default LivePeopleFaces;
