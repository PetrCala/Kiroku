import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import SessionNumberDrinks from '@components/SessionNumberBlock/SessionNumberDrinks';
import SessionNumberScale from '@components/SessionNumberBlock/SessionNumberScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useThemeStyles from '@hooks/useThemeStyles';
import formatKnownDuration from '@libs/formatKnownDuration';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getSessionNumbers} from '@libs/SessionNumbers';
import {isSessionPrivate} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import getFeedCardLabel from './getFeedCardLabel';
import type {FeedPerson} from './getFeedPerson';
import SessionFeedOwner from './SessionFeedOwner';

type JoinedFeedRowProps = {
  person: FeedPerson;

  now: number;

  /** Whether the strip is the card's bottom edge, and follows its corners */
  isAtBottom: boolean;

  /** Open that person's session */
  onOpen: (item: SessionFeedItem) => void;
};

/**
 * One person on a joint card (docs/joined-sessions.md, 8.1): who, for how long,
 * how much and what, and under it their night drink by drink, from edge to edge.
 * The strips are what separates the rows.
 */
function JoinedFeedRow({
  person: {item, profile, preferences},
  now,
  isAtBottom,
  onOpen,
}: JoinedFeedRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const palette = useResolvedPalette(preferences);
  const {ownerID, sessionId, session, isOwn} = item;
  const ownerName = isOwn
    ? translate('common.you')
    : (profile?.display_name ?? '');
  const isPrivate = isOwn && isSessionPrivate(session);
  const numbers = getSessionNumbers(session, {
    preferences,
    palette,
    ownerID,
    now,
  });
  const {units, isLive, drinkCounts} = numbers;
  const duration = formatKnownDuration(numbers, translate);
  const hasDetails = duration !== undefined || drinkCounts.length > 0;

  return (
    <PressableWithFeedback
      accessibilityLabel={getFeedCardLabel(
        {ownerName, isPrivate, numbers},
        translate,
      )}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => onOpen(item)}
      style={styles.joinedFeedRow}
      testID={`session-feed-joint-row-${sessionId}`}>
      <View style={styles.joinedFeedRowContent}>
        <ProfileImage
          photoUrl={profile?.photo_url}
          style={styles.avatarSmallNormal}
        />
        <View style={styles.flex1}>
          <View
            style={[styles.flexRow, styles.alignItemsBaseline, styles.gap3]}>
            <View style={styles.flex1}>
              <SessionFeedOwner
                ownerID={ownerID}
                name={ownerName}
                isLive={isLive}
                isPrivate={isPrivate}
              />
            </View>
            <View
              style={[styles.flexRow, styles.alignItemsBaseline, styles.gap1]}>
              <Text
                style={styles.joinedFeedUnits}
                testID="session-number-units">
                {units}
              </Text>
              <Text style={styles.mutedTextLabel} numberOfLines={1}>
                {translate('sessionNumbers.units', {unitCount: units})}
              </Text>
            </View>
          </View>
          {!!hasDetails && (
            <View style={styles.flexRow}>
              <Text
                style={[styles.mutedTextLabel, styles.flexShrink0]}
                numberOfLines={1}
                testID="session-number-duration">
                {duration}
              </Text>
              <SessionNumberDrinks drinkCounts={drinkCounts} />
            </View>
          )}
        </View>
      </View>
      <SessionNumberScale
        numbers={numbers}
        style={styles.mt2}
        cardRadius={
          isAtBottom ? styles.sessionFeedCard.borderRadius : undefined
        }
      />
    </PressableWithFeedback>
  );
}

JoinedFeedRow.displayName = 'JoinedFeedRow';

export default JoinedFeedRow;
