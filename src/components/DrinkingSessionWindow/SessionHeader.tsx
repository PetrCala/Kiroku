import React from 'react';
import Button from '@components/Button';
import ElapsedTime from '@components/ElapsedTime';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import {getSessionDisplayName} from '@libs/SessionName';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

type SessionHeaderProps = {
  /** The session on screen */
  session: DrinkingSession;

  /** Leave the screen */
  onBackPress: () => void;

  /** End a live session, or save the edits to a past one */
  onFinishPress: () => void;

  /** Whether the session can be ended or saved yet */
  isFinishDisabled: boolean;

  /** Open the session details sheet */
  onMenuPress: () => void;
};

/**
 * The session screen's one header row: back, the session's name over when it
 * runs from, the action that finishes it, and the door to everything else
 * about it.
 *
 * Ending sits up here rather than under the thumb on purpose. The bottom of
 * the screen belongs to logging drinks, and the one action that closes the
 * session should not be the easiest thing to hit by accident there. A live
 * session ends ("End"); a past one being edited holds its changes until they
 * are saved ("Save").
 */
function SessionHeader({
  session,
  onBackPress,
  onFinishPress,
  isFinishDisabled,
  onMenuPress,
}: SessionHeaderProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const isLive = !!session.ongoing;

  const subtitle = isLive ? (
    // One run of text: as a sibling of the label, the running time would lose
    // the space after the separator on web, where trailing spaces collapse.
    <Text style={styles.mutedTextLabel} numberOfLines={1}>
      {`${translate('liveSessionScreen.startedAt', {
        time: DateUtils.getLocalizedTime(session.start_time, session.timezone),
      })} · `}
      <ElapsedTime
        startTime={session.start_time}
        style={styles.mutedTextLabel}
        testID="session-elapsed-time"
      />
    </Text>
  ) : (
    <Text style={styles.mutedTextLabel} numberOfLines={1}>
      {DateUtils.getLocalizedDay(
        session.start_time,
        session.timezone,
        CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT,
      )}
    </Text>
  );

  return (
    <HeaderWithBackButton
      onBackButtonPress={onBackPress}
      shouldAlignTitleStart
      title={
        <Text
          style={[styles.headerText, styles.textLarge]}
          numberOfLines={1}
          testID="session-name-heading">
          {getSessionDisplayName(session)}
        </Text>
      }
      subtitle={subtitle}
      customRightButton={
        <PressableWithFeedback
          accessibilityLabel={translate('liveSessionScreen.sessionDetails')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={onMenuPress}
          style={styles.touchableButtonImage}
          testID="session-menu-button">
          <Icon src={KirokuIcons.ThreeDots} fill={theme.icon} />
        </PressableWithFeedback>
      }>
      {/* Neutral while a session runs, so the yellow on this screen stays with
          logging a drink. Saving a past session is the step its edits wait
          for, so there it takes the primary colour. */}
      <Button
        small
        success={!isLive}
        isDisabled={isFinishDisabled}
        text={translate(isLive ? 'liveSessionScreen.end' : 'common.save')}
        accessibilityLabel={translate(
          isLive
            ? 'liveSessionScreen.endSession'
            : 'liveSessionScreen.saveSession',
        )}
        onPress={onFinishPress}
        testID="session-finish-button"
      />
    </HeaderWithBackButton>
  );
}

SessionHeader.displayName = 'SessionHeader';

export default SessionHeader;
export type {SessionHeaderProps};
