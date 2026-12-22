import React, {useCallback, useEffect, useState} from 'react';
import type {StackScreenProps} from '@react-navigation/stack';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import Button from '@components/Button';
import CheckboxWithLabel from '@components/CheckboxWithLabel';
import ConfirmModal from '@components/ConfirmModal';
import ErrorMessageRow from '@components/ErrorMessageRow';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import MenuItem from '@components/MenuItem';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useStyledSafeAreaInsets from '@hooks/useStyledSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {ProfileNavigatorParamList} from '@libs/Navigation/types';
import * as Block from '@userActions/Block';
import * as Report from '@userActions/Report';
import type {ReportReason} from '@userActions/Report';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {TranslationPaths} from '@src/languages/types';
import type SCREENS from '@src/SCREENS';
import type {PrivacyMetadata} from '@src/types/onyx';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import variables from '@src/styles/variables';

type ReportUserScreenProps = StackScreenProps<
  ProfileNavigatorParamList,
  typeof SCREENS.PROFILE.REPORT_USER
>;

type ReasonOption = {
  reason: ReportReason;
  translationKey: TranslationPaths;
};

// Pair each wire-contract reason (CONST.REPORT.REASON, shared with kiroku-api)
// with its English label key. The order here is the order shown to the user.
const REASONS = [
  {
    reason: CONST.REPORT.REASON.INAPPROPRIATE_NAME,
    translationKey: 'reportUserScreen.reasons.inappropriateName',
  },
  {
    reason: CONST.REPORT.REASON.INAPPROPRIATE_PHOTO,
    translationKey: 'reportUserScreen.reasons.inappropriatePhoto',
  },
  {
    reason: CONST.REPORT.REASON.HARASSMENT,
    translationKey: 'reportUserScreen.reasons.harassment',
  },
  {
    reason: CONST.REPORT.REASON.OTHER,
    translationKey: 'reportUserScreen.reasons.other',
  },
] as const satisfies readonly ReasonOption[];

// Reported about one session photo instead. Offered only when the screen was
// opened from a photo, since it is the only reason that needs a path to mean
// anything, and it replaces the profile-photo reason, which is about the avatar.
const PHOTO_REASON = {
  reason: CONST.REPORT.REASON.PHOTO,
  translationKey: 'reportUserScreen.reasons.sessionPhoto',
} as const satisfies ReasonOption;

// Reported about one drinking session. Offered only when the screen was opened
// from a session (its page or its feed card), where it goes first.
const SESSION_REASON = {
  reason: CONST.REPORT.REASON.SESSION,
  translationKey: 'reportUserScreen.reasons.session',
} as const satisfies ReasonOption;

// The reasons a session report can carry its session id with. The name and
// profile photo reasons are about the profile, not the session, so they go
// without it.
const SESSION_SCOPED_REASONS: ReadonlySet<ReportReason> = new Set([
  CONST.REPORT.REASON.SESSION,
  CONST.REPORT.REASON.HARASSMENT,
  CONST.REPORT.REASON.OTHER,
]);

/** The reasons to offer, in order, for what the screen was opened from. */
function getReasons(
  objectPath: string | undefined,
  sessionId: string | undefined,
): readonly ReasonOption[] {
  if (objectPath) {
    return [
      PHOTO_REASON,
      ...REASONS.filter(
        ({reason}) => reason !== CONST.REPORT.REASON.INAPPROPRIATE_PHOTO,
      ),
    ];
  }
  if (sessionId) {
    return [SESSION_REASON, ...REASONS];
  }
  return REASONS;
}

/** The reason preselected for what the screen was opened from, if any. */
function getInitialReason(
  objectPath: string | undefined,
  sessionId: string | undefined,
): ReportReason | null {
  if (objectPath) {
    return PHOTO_REASON.reason;
  }
  if (sessionId) {
    return SESSION_REASON.reason;
  }
  return null;
}

/** The prompt above the reasons for what the screen was opened from. */
function getPromptKey(
  objectPath: string | undefined,
  sessionId: string | undefined,
): TranslationPaths {
  if (objectPath) {
    return 'reportUserScreen.photoPrompt';
  }
  if (sessionId) {
    return 'reportUserScreen.sessionPrompt';
  }
  return 'reportUserScreen.prompt';
}

function ReportUserScreen({route}: ReportUserScreenProps) {
  const {userID, objectPath, sessionId} = route.params;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  // Mimic FormWrapper (the FeedbackScreen/ReportBugScreen footer): the screen
  // disables ScreenWrapper's own bottom inset and pads the area below the
  // submit button itself, with the device's bottom inset or pb5 when there is
  // none (e.g. Android, devices without a home indicator).
  const {safeAreaPaddingBottomStyle} = useStyledSafeAreaInsets();
  const {isOffline} = useNetwork();
  // Offline, ScreenWrapper pads the bottom inset itself, under its offline bar.
  const footerPaddingStyle =
    !isOffline && safeAreaPaddingBottomStyle.paddingBottom
      ? safeAreaPaddingBottomStyle
      : styles.pb5;
  // A report opened from a photo or a session starts on that reason: it is
  // what the user tapped, and the other reasons are about the user in general.
  const reasons = getReasons(objectPath, sessionId);
  const [selectedReason, setSelectedReason] = useState<ReportReason | null>(
    () => getInitialReason(objectPath, sessionId),
  );
  const [description, setDescription] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const reportSelector = useCallback(
    (data: OnyxEntry<PrivacyMetadata>) => data?.reports?.[userID],
    [userID],
  );
  const [report] = useOnyx(ONYXKEYS.PRIVACY_METADATA, {
    selector: reportSelector,
  });
  // An earlier report of this user may have left its outcome behind, which
  // must not read as the outcome of this one.
  useEffect(() => {
    Report.forgetReportOutcome(userID);
  }, [userID]);

  const hasFailed = !isEmptyObject(report?.errors ?? {});
  const isReceived = isSubmitted && !!report?.isConfirmed;
  const isAwaitingAnswer = isSubmitted && !hasFailed && !isReceived;
  // Offline, the answer can be a long way off: say the report is saved.
  const isQueued = isAwaitingAnswer && isOffline && !!report?.pendingAction;
  const isSending = isAwaitingAnswer && !isOffline;

  const onSubmit = () => {
    if (!selectedReason) {
      return;
    }
    // Compute the optional description outside the try/catch: the React Compiler
    // rejects value expressions (logical/ternary) inside a try block.
    const trimmedDescription = description.trim();
    const reportDescription =
      trimmedDescription.length > 0 ? trimmedDescription : undefined;
    // Only the photo reason is about a specific object; sending the path with
    // any other reason would file a report the server rejects. Computed here
    // for the same reason as the description above.
    const reportObjectPath =
      selectedReason === CONST.REPORT.REASON.PHOTO ? objectPath : undefined;
    // The session goes with the reasons that can be about it; the name and
    // profile photo reasons are about the profile.
    const reportSessionId = SESSION_SCOPED_REASONS.has(selectedReason)
      ? sessionId
      : undefined;
    try {
      // What the screen says next follows the write's outcome in Onyx.
      Report.reportUser(
        userID,
        selectedReason,
        reportDescription,
        reportObjectPath,
        reportSessionId,
      );
      // Opt-in graft: block only after the report when the user asked for it.
      // The order matters: the request queue sends writes one at a time in the
      // order they were made, and a session report must reach the server
      // before the block, which hides the session from the reporter.
      if (alsoBlock) {
        Block.blockUser(userID);
      }
      setIsSubmitted(true);
    } catch (error) {
      ErrorUtils.raiseAppError(ERRORS.USER.COULD_NOT_REPORT_USER, error);
    }
  };

  const onSuccessConfirm = () => {
    setIsSubmitted(false);
    Navigation.goBack();
  };

  return (
    <ScreenWrapper
      includeSafeAreaPaddingBottom={false}
      testID={ReportUserScreen.displayName}>
      <HeaderWithBackButton
        title={translate('reportUserScreen.title')}
        onBackButtonPress={Navigation.goBack}
      />
      <ScrollView
        style={[styles.flex1]}
        contentContainerStyle={[
          styles.flexGrow1,
          styles.ph5,
          footerPaddingStyle,
        ]}>
        <View style={styles.flexGrow1}>
          <Text style={[styles.mb3]}>
            {translate(getPromptKey(objectPath, sessionId))}
          </Text>
          {reasons.map(({reason, translationKey}) => (
            <MenuItem
              key={reason}
              title={translate(translationKey)}
              shouldShowSelectedState
              isSelected={selectedReason === reason}
              onPress={() => setSelectedReason(reason)}
              wrapperStyle={[styles.ph0]}
            />
          ))}
          <TextInput
            accessibilityLabel={translate('reportUserScreen.descriptionLabel')}
            label={translate('reportUserScreen.descriptionLabel')}
            role={CONST.ROLE.PRESENTATION}
            value={description}
            onChangeText={setDescription}
            autoGrowHeight
            maxAutoGrowHeight={variables.textInputAutoGrowMaxHeight}
            maxLength={CONST.DESCRIPTION_LIMIT}
            spellCheck={false}
            containerStyles={[styles.mt5]}
          />
          <CheckboxWithLabel
            label={translate('reportUserScreen.alsoBlock')}
            accessibilityLabel={translate('reportUserScreen.alsoBlock')}
            isChecked={alsoBlock}
            onInputChange={value => setAlsoBlock(value ?? false)}
            style={[styles.mt5]}
          />
        </View>
        <ErrorMessageRow
          errors={report?.errors}
          errorRowStyles={styles.mt5}
          onClose={() => {
            // Dismissing the error ends this attempt, so the form works again.
            setIsSubmitted(false);
            Report.clearReportError(userID);
          }}
        />
        <Button
          success
          large
          style={styles.mt5}
          text={translate('reportUserScreen.submit')}
          onPress={onSubmit}
          isLoading={isSending}
          isDisabled={!selectedReason || isAwaitingAnswer}
        />
      </ScrollView>
      <ConfirmModal
        isVisible={isReceived || isQueued}
        title={translate(
          isReceived
            ? 'reportUserScreen.successTitle'
            : 'reportUserScreen.queuedTitle',
        )}
        prompt={translate(
          isReceived
            ? 'reportUserScreen.successMessage'
            : 'reportUserScreen.queuedMessage',
        )}
        confirmText={translate('common.ok')}
        onConfirm={onSuccessConfirm}
        onCancel={onSuccessConfirm}
        shouldShowCancelButton={false}
        success
      />
    </ScreenWrapper>
  );
}

ReportUserScreen.displayName = 'ReportUserScreen';

export default ReportUserScreen;
