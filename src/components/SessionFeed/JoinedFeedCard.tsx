import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import Text from '@components/Text';
import useDayStartHour from '@hooks/useDayStartHour';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {JoinedSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import describeFeedItem from './describeFeedItem';
import {isSameFeedPerson} from './getFeedPerson';
import type {FeedPerson} from './getFeedPerson';
import getPeopleLines, {describePeople} from './getPeopleLines';
import JoinedFeedFaces from './JoinedFeedFaces';
import JoinedFeedNames from './JoinedFeedNames';
import JoinedFeedPhotos from './JoinedFeedPhotos';
import JoinedFeedRow from './JoinedFeedRow';

const MENU_ICON_SIZE = 16;

/** Up to this many people have a row each. */
const MAX_ROWS = 4;

type JoinedFeedCardProps = {
  joinedID: JoinedSessionId;

  /** The people in the entry's order, at least two */
  people: FeedPerson[];

  /** "Now", taken by the list so that every card agrees on it */
  now: number;

  /** Open one person's session */
  onOpen: (item: SessionFeedItem) => void;

  /** Open one person's profile, from the face in their row */
  onOpenProfile: (userID: UserID) => void;

  /** Open the page with everybody's */
  onOpenJoined: (joinedID: JoinedSessionId) => void;

  /** Open what's behind "...", which the card has when the user is on it */
  onOpenMenu: (item: SessionFeedItem) => void;
};

/**
 * Sessions people had together as one card on Home, a row each
 * (docs/joined-sessions.md, 8.1): who and when, everybody's photos, and then
 * every person with their own number, drinks and strip.
 *
 * Every row is a button of its own that opens that person's session, with their
 * face leading to their profile, and the rest of the card, the faces on top
 * included, leads to the page with all of them. The buttons lie beside
 * each other, never inside one another.
 */
function JoinedFeedCard({
  joinedID,
  people,
  now,
  onOpen,
  onOpenProfile,
  onOpenJoined,
  onOpenMenu,
}: JoinedFeedCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const today = useToday();

  const [first] = people;
  const dayStartHour = useDayStartHour(first.preferences);
  const {sessionName, day} = describeFeedItem(
    first.item,
    first.profile,
    dayStartHour,
    today,
    translate,
  );
  const names = people.map(({item, profile}) =>
    item.isOwn ? translate('common.you') : (profile?.display_name ?? ''),
  );
  const [fullLine] = getPeopleLines(names);
  const hasPhotos = people.some(
    ({item}) => Object.keys(item.session.photos ?? {}).length > 0,
  );
  const rows =
    people.length > MAX_ROWS ? people.slice(0, MAX_ROWS - 1) : people;
  const moreCount = people.length - rows.length;
  const openJoined = () => onOpenJoined(joinedID);

  return (
    <View
      style={styles.sessionFeedCard}
      testID={`session-feed-joint-${joinedID}`}>
      <PressableWithFeedback
        accessibilityLabel={[
          fullLine ? describePeople(fullLine, translate) : '',
          sessionName,
          day,
        ]
          .filter(part => part !== '')
          .join(', ')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={openJoined}
        style={[styles.sessionFeedWho, !first.item.isOwn && styles.pr3]}
        testID={`session-feed-joint-who-${joinedID}`}>
        <JoinedFeedFaces people={people} />
        <View style={styles.flex1}>
          <JoinedFeedNames names={names} />
          <Text style={styles.mutedTextLabel} numberOfLines={1}>
            {`${sessionName} · ${day}`}
          </Text>
        </View>
      </PressableWithFeedback>
      {!!hasPhotos && (
        <View style={styles.pt2}>
          {/* The list reuses a card for another entry as it scrolls. Where the
              user swiped to on the last one mustn't come along. */}
          <JoinedFeedPhotos
            key={joinedID}
            joinedID={joinedID}
            people={people}
            now={now}
          />
        </View>
      )}
      {rows.map((person, index) => (
        <JoinedFeedRow
          key={person.item.sessionId}
          person={person}
          now={now}
          isAtBottom={moreCount === 0 && index === rows.length - 1}
          onOpen={onOpen}
          onOpenProfile={onOpenProfile}
        />
      ))}
      {moreCount > 0 && (
        <PressableWithFeedback
          accessibilityLabel={translate('homeScreen.feed.joined.more', {
            count: moreCount,
          })}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={openJoined}
          style={styles.joinedFeedMore}
          testID={`session-feed-joint-more-${joinedID}`}>
          <Text style={[styles.textLabel, styles.textStrong]}>
            {translate('homeScreen.feed.joined.more', {count: moreCount})}
          </Text>
        </PressableWithFeedback>
      )}
      {!!first.item.isOwn && (
        <PressableWithoutFeedback
          accessibilityLabel={translate('sessionMenu.open')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => onOpenMenu(first.item)}
          style={styles.sessionFeedMenuButton}
          testID={`session-feed-menu-${first.item.sessionId}`}>
          <Icon
            src={KirokuIcons.ThreeDots}
            width={MENU_ICON_SIZE}
            height={MENU_ICON_SIZE}
            fill={theme.icon}
          />
        </PressableWithoutFeedback>
      )}
    </View>
  );
}

JoinedFeedCard.displayName = 'JoinedFeedCard';

export default React.memo(
  JoinedFeedCard,
  (previous, next) =>
    previous.joinedID === next.joinedID &&
    previous.people.length === next.people.length &&
    previous.people.every((person, index) =>
      isSameFeedPerson(person, next.people[index]),
    ) &&
    previous.now === next.now &&
    previous.onOpen === next.onOpen &&
    previous.onOpenProfile === next.onOpenProfile &&
    previous.onOpenJoined === next.onOpenJoined &&
    previous.onOpenMenu === next.onOpenMenu,
);
export type {JoinedFeedCardProps};
