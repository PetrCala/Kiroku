import React, {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {Keyboard, View} from 'react-native';
import type {
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
} from 'react-native';
import Button from '@components/Button';
import ElapsedTime from '@components/ElapsedTime';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import PressableWithoutFeedback from '@components/Pressable/PressableWithoutFeedback';
import RNTextInput from '@components/RNTextInput';
import type {AnimatedTextInputRef} from '@components/RNTextInput';
import Text from '@components/Text';
import Tooltip from '@components/Tooltip';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import {getLocalizedSessionDay} from '@libs/DrinkingSessionUtils';
import {getSessionDisplayName, resolveSessionRename} from '@libs/SessionName';
import variables from '@styles/variables';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

/** How long the reason a name was refused stays under the name. */
const NAME_ERROR_DURATION_MS = 4000;

type SessionHeaderProps = {
  /** The session's id */
  sessionId: DrinkingSessionId;

  /** The session on screen */
  session: DrinkingSession;

  /** Leave the screen */
  onBackPress: () => void;

  /** End a live session, or save the edits to a past one */
  onFinishPress: () => void;

  /** Whether the session can be ended or saved yet */
  isFinishDisabled: boolean;

  /**
   * Whether the name can be renamed in place. A shared session's name is its
   * host's to change.
   */
  canRename?: boolean;

  /**
   * Whether the action that ends or saves the session shows at all. Only the
   * host ends a shared session.
   */
  shouldShowFinish?: boolean;

  /**
   * Leave a shared session. Shown where the action above would be, when that
   * one isn't: everyone but the host leaves from here.
   */
  onLeavePress?: () => void;

  /** A small control before the finish action, such as Invite */
  accessory?: ReactNode;
};

/**
 * The session screen's header row: back, the session's name over when it
 * runs from, and the action that finishes it.
 *
 * The name is renamed where it stands. A tap turns it into a field holding
 * the current name, and leaving the field keeps what was typed. There is no
 * Save button: Done on the keyboard, a tap anywhere else, or Enter all leave
 * the field, and Escape leaves it without the change.
 *
 * Ending sits up here on purpose. The bottom of the screen belongs to logging
 * drinks, and the one action that closes the session should not be the
 * easiest thing to hit by accident there. A live session ends ("End
 * session"); a past one being edited holds its changes until they are saved
 * ("Save").
 */
function SessionHeader({
  sessionId,
  session,
  onBackPress,
  onFinishPress,
  isFinishDisabled,
  canRename = true,
  shouldShowFinish = true,
  onLeavePress,
  accessory,
}: SessionHeaderProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isExtraSmallScreenWidth} = useResponsiveLayout();
  const dayStartHour = useOwnDayStartHour();
  const isLive = !!session.ongoing;
  const displayName = getSessionDisplayName(session, dayStartHour);

  // The text in the name field while it is open, or null while the name is
  // only shown.
  const [draftName, setDraftName] = useState<string | null>(null);
  const [isNameRefused, setIsNameRefused] = useState(false);
  const inputRef = useRef<AnimatedTextInputRef | null>(null);
  // Set by Escape, so the blur that follows drops the draft.
  const isRenameCancelledRef = useRef(false);

  useEffect(() => {
    if (!isNameRefused) {
      return;
    }
    const timeout = setTimeout(
      () => setIsNameRefused(false),
      NAME_ERROR_DURATION_MS,
    );
    return () => clearTimeout(timeout);
  }, [isNameRefused]);

  const startRename = () => {
    isRenameCancelledRef.current = false;
    setIsNameRefused(false);
    setDraftName(displayName);
  };

  // Every way out of the field ends in a blur, so this is the one place a
  // rename is decided.
  const finishRename = () => {
    if (draftName === null) {
      return;
    }
    setDraftName(null);
    if (isRenameCancelledRef.current) {
      return;
    }
    const rename = resolveSessionRename(session, draftName, dayStartHour);
    if (rename.type === 'invalid') {
      setIsNameRefused(true);
      return;
    }
    if (rename.type === 'rename') {
      DS.updateSessionName(sessionId, session, rename.name);
    }
  };

  const cancelRenameOnEscape = (
    event: NativeSyntheticEvent<TextInputKeyPressEventData>,
  ) => {
    if (event.nativeEvent.key !== 'Escape') {
      return;
    }
    isRenameCancelledRef.current = true;
    inputRef.current?.blur();
  };

  const startedLine = isLive ? (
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
      {getLocalizedSessionDay(
        session,
        dayStartHour,
        CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT,
      )}
    </Text>
  );

  return (
    <View dataSet={{dragArea: false}} style={styles.sessionHeaderBar}>
      <Tooltip text={translate('common.back')}>
        <PressableWithoutFeedback
          onPress={() => {
            Keyboard.dismiss();
            onBackPress();
          }}
          style={styles.touchableButtonImage}
          role={CONST.ROLE.BUTTON}
          accessibilityLabel={translate('common.back')}
          nativeID={CONST.BACK_BUTTON_NATIVE_ID}>
          <Icon
            src={KirokuIcons.BackArrow}
            width={variables.iconBottomBar}
            height={variables.iconBottomBar}
            fill={theme.heading}
          />
        </PressableWithoutFeedback>
      </Tooltip>
      <View style={styles.sessionHeaderTitle}>
        {canRename ? null : (
          <Text
            style={[styles.headerText, styles.textLarge]}
            numberOfLines={1}
            testID="session-name-heading">
            {displayName}
          </Text>
        )}
        {canRename && draftName === null ? (
          <PressableWithFeedback
            accessibilityLabel={translate('sessionNameScreen.title')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={startRename}
            style={styles.sessionNameButton}
            testID="session-name-button">
            <Text
              style={[styles.headerText, styles.textLarge, styles.flexShrink1]}
              numberOfLines={1}
              testID="session-name-heading">
              {displayName}
            </Text>
            {/* On the narrowest phones the name needs the room more. */}
            {isExtraSmallScreenWidth ? null : (
              <Icon
                src={KirokuIcons.Edit}
                fill={theme.icon}
                width={variables.iconSizeExtraSmall}
                height={variables.iconSizeExtraSmall}
              />
            )}
          </PressableWithFeedback>
        ) : null}
        {canRename && draftName !== null ? (
          <RNTextInput
            // The wrapper only passes its handle to a callback ref.
            ref={(input: AnimatedTextInputRef | null) => {
              inputRef.current = input;
            }}
            accessibilityLabel={translate('sessionNameScreen.title')}
            value={draftName}
            onChangeText={setDraftName}
            onBlur={finishRename}
            onSubmitEditing={() => inputRef.current?.blur()}
            onKeyPress={cancelRenameOnEscape}
            autoFocus
            selectTextOnFocus
            maxLength={CONST.SESSION_NAME_CHARACTER_LIMIT}
            returnKeyType="done"
            style={styles.sessionNameInput}
            testID="session-name-input"
          />
        ) : null}
        {isNameRefused ? (
          <Text
            style={[styles.mutedTextLabel, styles.textDanger]}
            numberOfLines={1}
            testID="session-name-error">
            {translate('personalDetails.error.containsProfanity')}
          </Text>
        ) : (
          startedLine
        )}
      </View>
      {accessory}
      {/* Saving a past session is the step its edits wait for, so there the
          button takes the primary colour. */}
      {shouldShowFinish ? (
        <Button
          medium
          success={!isLive}
          isDisabled={isFinishDisabled}
          text={translate(
            isLive ? 'liveSessionScreen.endSession' : 'common.save',
          )}
          accessibilityLabel={translate(
            isLive
              ? 'liveSessionScreen.endSession'
              : 'liveSessionScreen.saveSession',
          )}
          innerStyles={isLive ? styles.sessionEndButton : undefined}
          onPress={onFinishPress}
          testID="session-finish-button"
        />
      ) : null}
      {!shouldShowFinish && onLeavePress ? (
        <Button
          medium
          text={translate('sharedSessionAdmin.leave')}
          accessibilityLabel={translate('sharedSessionAdmin.leaveSession')}
          innerStyles={styles.sessionEndButton}
          onPress={onLeavePress}
          testID="session-leave-button"
        />
      ) : null}
    </View>
  );
}

SessionHeader.displayName = 'SessionHeader';

export default SessionHeader;
export type {SessionHeaderProps};
