import React from 'react';
import {View} from 'react-native';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import JoinedJoinActions from '@components/JoinedSession/JoinedJoinActions';
import JoinSessionHeader from '@components/SharedSession/JoinSessionHeader';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import Text from '@components/Text';
import useJoinedJoin from '@hooks/useJoinedJoin';
import useJoinedSession from '@hooks/useJoinedSession';
import useLocalize from '@hooks/useLocalize';
import useOpenSessionWhenMember from '@hooks/useOpenSessionWhenMember';
import useOwnLiveSession from '@hooks/useOwnLiveSession';
import useThemeStyles from '@hooks/useThemeStyles';
import {joinWithCode} from '@userActions/JoinedSession';
import {openJoinedSession} from '@userActions/SharedSessionJoin';
import type {JoinedSessionPreview} from '@src/types/onyx';

/**
 * Whose code it is, for the top of the screen. Without a time: the server only
 * says when the link was made, which can be hours into the evening.
 */
function JoinedPreviewHeader({preview}: {preview: JoinedSessionPreview}) {
  const {translate} = useLocalize();
  const {profile} = preview.person;
  return (
    <JoinSessionHeader
      photoUrl={profile.photo_url}
      isHost={false}
      title={
        profile.display_name?.trim() ||
        translate('joinedSession.rounds.someone')
      }
      lines={[
        translate('sharedSessionJoin.people', {count: preview.member_count}),
      ]}
    />
  );
}

type JoinJoinedSessionProps = {
  /** Test ID of the screen it's part of */
  testID: string;

  /** The code, normalized */
  code: string;

  preview: JoinedSessionPreview;

  onBack: () => void;

  /** Called when the code turned out to be dead after all */
  onNotFound: () => void;
};

/**
 * Joining sessions by a code, signed in: who is out and since when, what it
 * means for the user's own session, and one button. Nothing is asked about that
 * session, because nothing happens to it. Without one, joining starts it.
 *
 * Part of the screen a join link opens (`JoinSharedSessionScreen`), for a code
 * that turns out to be of this kind.
 */
function JoinJoinedSession({
  testID,
  code,
  preview,
  onBack,
  onNotFound,
}: JoinJoinedSessionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const ownSession = useOwnLiveSession();
  const current = useJoinedSession(ownSession?.joined_id);
  // The user's own code, or one they've joined with already.
  const isInIt = !!current && current.join_code === code;
  const flow = useJoinedJoin({
    send: options =>
      joinWithCode(code, options).then(result => {
        if (result.kind === 'not_found') {
          onNotFound();
        }
        return result;
      }),
    ownSession,
    targetJoinedID: isInIt ? current.id : undefined,
  });
  const isOpeningOwn = useOpenSessionWhenMember(
    isInIt && !flow.isJoining,
    () => {
      const sessionId = ownSession?.id ?? '';
      return openJoinedSession(sessionId).then(isOpen => ({sessionId, isOpen}));
    },
  );

  const title = translate('sharedSessionJoin.title');
  if (isOpeningOwn) {
    return (
      <JoinSessionLayout testID={testID} title={title} onBack={onBack}>
        <View style={styles.alignItemsCenter} testID="joined-join-opening">
          <FlexibleLoadingIndicator />
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('sharedSessionJoin.opening')}
          </Text>
        </View>
      </JoinSessionLayout>
    );
  }
  return (
    <JoinSessionLayout
      testID={testID}
      title={title}
      onBack={onBack}
      footer={
        <JoinedJoinActions
          flow={flow}
          joinText={translate('sharedSessionJoin.join')}
          secondaryText={translate('common.cancel')}
          onSecondaryPress={onBack}
          secondaryTestID="joined-join-cancel"
        />
      }>
      <JoinedPreviewHeader preview={preview} />
      <Text
        style={[styles.textNormal, styles.textAlignCenter]}
        testID="joined-join-explain">
        {translate('joinedSession.join.keepsYours', {
          displayName:
            preview.member_count > 1
              ? undefined
              : preview.person.profile.display_name?.trim(),
        })}
      </Text>
      {ownSession ? null : (
        <Text
          style={[styles.textNormal, styles.textAlignCenter, styles.mt3]}
          testID="joined-join-starts">
          {translate('joinedSession.join.startsYours')}
        </Text>
      )}
    </JoinSessionLayout>
  );
}

JoinJoinedSession.displayName = 'JoinJoinedSession';

export default JoinJoinedSession;
export {JoinedPreviewHeader};
export type {JoinJoinedSessionProps};
