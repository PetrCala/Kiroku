import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useCurrentTime from '@hooks/useCurrentTime';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import formatSessionDuration from '@libs/formatSessionDuration';
import SessionMemberAvatar from './SessionMemberAvatar';

type JoinSessionHeaderProps = {
  /** The avatar to show: the host's, or the inviter's. Empty for the default. */
  photoUrl: string | null | undefined;

  /** Whether the avatar is the host's, who wears the crown */
  isHost: boolean;

  /** The headline: the session's name, or the question that joins it */
  title: string;

  /** Short lines under the headline, such as who hosts it */
  lines: string[];

  /** When the session started, for "live for 1h 20m"; omit when unknown */
  startTime?: number;

  /** How many people are in it, said next to how long it has been live */
  memberCount?: number;
};

type LiveLineProps = {
  startTime: number;
  memberCount: number | undefined;
};

/**
 * "3 people · live for 1h 20m". It reads the shared clock itself, so only
 * this line re-renders as the minutes go by.
 */
function LiveLine({startTime, memberCount}: LiveLineProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const now = useCurrentTime();
  const liveFor = translate('sharedSessionJoin.liveFor', {
    duration: formatSessionDuration(now - startTime),
  });
  const text =
    memberCount === undefined
      ? liveFor
      : `${translate('sharedSessionJoin.people', {count: memberCount})} · ${liveFor}`;
  return (
    <Text
      style={[styles.textLabelSupporting, styles.textAlignCenter, styles.mt1]}
      testID="shared-session-join-live-line">
      {text}
    </Text>
  );
}

/**
 * The top of the Join and invite screens: a person's avatar, the session as a
 * headline, and a line or two about it. Laid out like the friend invite
 * screen (`AddFriendScreen`), so both kinds of invite look alike.
 */
function JoinSessionHeader({
  photoUrl,
  isHost,
  title,
  lines,
  startTime,
  memberCount,
}: JoinSessionHeaderProps) {
  const styles = useThemeStyles();
  return (
    <View
      style={[styles.alignItemsCenter, styles.mb5]}
      testID="shared-session-join-header">
      <SessionMemberAvatar photoUrl={photoUrl} isHost={isHost} place="join" />
      <Text
        style={[styles.headerText, styles.textAlignCenter, styles.mt3]}
        testID="shared-session-join-title">
        {title}
      </Text>
      {lines.map(line => (
        <Text
          key={line}
          style={[
            styles.textLabelSupporting,
            styles.textAlignCenter,
            styles.mt1,
          ]}>
          {line}
        </Text>
      ))}
      {startTime !== undefined ? (
        <LiveLine startTime={startTime} memberCount={memberCount} />
      ) : null}
    </View>
  );
}

JoinSessionHeader.displayName = 'JoinSessionHeader';

export default JoinSessionHeader;
