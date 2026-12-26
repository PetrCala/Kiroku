import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSessionDescription from '@hooks/useSessionDescription';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionForInvite} from '@libs/JoinedSessionUtils';
import {isSessionPrivate} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

/** One of the user's own sessions, or a new one for that evening. */
type Evening = {sessionId: DrinkingSessionId} | 'new';

type OptionProps = {
  title: string;
  description: string;
  isChosen: boolean;
  isDisabled: boolean;
  onPress: () => void;
  testID: string;
};

/** One answer in a box, as in the session visibility choice. */
function Option({
  title,
  description,
  isChosen,
  isDisabled,
  onPress,
  testID,
}: OptionProps) {
  const styles = useThemeStyles();
  return (
    <PressableWithFeedback
      accessibilityLabel={`${title}, ${description}`}
      role={CONST.ROLE.RADIO}
      aria-checked={isChosen}
      disabled={isDisabled}
      onPress={onPress}
      style={[
        styles.sessionVisibilityChoice,
        isChosen && styles.sessionVisibilityChoiceChosen,
      ]}
      testID={testID}>
      <View
        style={[
          styles.radioButton,
          isChosen && styles.sessionVisibilityChoiceChosen,
        ]}>
        {isChosen ? <View style={styles.radioButtonDot} /> : null}
      </View>
      <View style={styles.flex1}>
        <Text style={styles.sessionVisibilityChoiceTitle}>{title}</Text>
        <Text style={styles.mutedTextLabel}>{description}</Text>
      </View>
    </PressableWithFeedback>
  );
}

type SessionOptionProps = Pick<
  OptionProps,
  'isChosen' | 'isDisabled' | 'onPress'
> & {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;
};

function SessionOption({sessionId, session, ...rest}: SessionOptionProps) {
  const {translate} = useLocalize();
  const {name, day, units} = useSessionDescription(session);
  const details = [
    session.ongoing ? translate('joinedSession.join.running') : day,
    units,
  ];
  // Joined, it still shows them together with nobody.
  if (isSessionPrivate(session)) {
    details.push(translate('homeScreen.feed.onlyYou'));
  }
  return (
    <Option
      title={name}
      description={details.join(' · ')}
      testID={`joined-evening-${sessionId}`}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...rest}
    />
  );
}

type EveningChoiceProps = {
  /** The user's sessions it may have been, the likeliest first */
  sessions: SessionForInvite[];

  /** The chosen answer */
  value: Evening;

  /** Called with the answer that was tapped */
  onChange: (value: Evening) => void;

  /** Whether the answers can be changed (not while joining) */
  isDisabled?: boolean;
};

/**
 * "Which of these was it?": the user's own sessions from around the evening an
 * invite is about, and a new one in case they logged nothing.
 */
function EveningChoice({
  sessions,
  value,
  onChange,
  isDisabled = false,
}: EveningChoiceProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View
      role={CONST.ROLE.RADIOGROUP}
      aria-label={translate('joinedSession.join.which')}
      style={styles.gap2}>
      {sessions.map(({sessionId, session}) => (
        <SessionOption
          key={sessionId}
          sessionId={sessionId}
          session={session}
          isChosen={value !== 'new' && value.sessionId === sessionId}
          isDisabled={isDisabled}
          onPress={() => onChange({sessionId})}
        />
      ))}
      <Option
        title={translate('joinedSession.join.addEvening')}
        description={translate('joinedSession.join.addEveningDescription')}
        isChosen={value === 'new'}
        isDisabled={isDisabled}
        onPress={() => onChange('new')}
        testID="joined-evening-new"
      />
    </View>
  );
}

EveningChoice.displayName = 'EveningChoice';

export default EveningChoice;
export type {Evening, EveningChoiceProps};
