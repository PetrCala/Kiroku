import {useIsFocused} from '@react-navigation/native';
import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import ConfirmModal from '@components/ConfirmModal';
import FixedFooter from '@components/FixedFooter';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import variables from '@styles/variables';
import {getGroupErrorKind, reportGroup} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import type {ReportReason} from '@userActions/Report';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {GroupID} from '@src/types/onyx';
import GroupChoiceRow from './GroupChoiceRow';

/**
 * The reasons that make sense for a group, in the order they're offered. Its
 * picture is one of ours, so there's nothing to report about it.
 */
const REASONS = [
  {
    reason: CONST.REPORT.REASON.INAPPROPRIATE_NAME,
    text: 'reportUserScreen.reasons.inappropriateName',
  },
  {
    reason: CONST.REPORT.REASON.HARASSMENT,
    text: 'reportUserScreen.reasons.harassment',
  },
  {
    reason: CONST.REPORT.REASON.OTHER,
    text: 'reportUserScreen.reasons.other',
  },
] as const satisfies ReadonlyArray<{
  reason: ReportReason;
  text: TranslationPaths;
}>;

type GroupReportFormProps = {
  groupID: GroupID;

  /** The report is in, and the user has read that it is */
  onDone: () => void;
};

/** Reporting a group: why, a few words if the user has any, and send. */
function GroupReportForm({groupID, onDone}: GroupReportFormProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const isFocused = useIsFocused();
  const [reason, setReason] = useState<ReportReason>();
  const [description, setDescription] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isReceived, setIsReceived] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  const submit = () => {
    if (!reason || isSending) {
      return;
    }
    setIsSending(true);
    setErrorKind(undefined);
    reportGroup(groupID, {reason, description})
      .then(() => setIsReceived(true))
      .catch((error: unknown) => setErrorKind(getGroupErrorKind(error)))
      .finally(() => setIsSending(false));
  };

  const finish = () => {
    setIsReceived(false);
    onDone();
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={[styles.pt3, styles.pb5]}
        keyboardShouldPersistTaps="handled">
        <Text style={[styles.textNormal, styles.ph5, styles.pb4]}>
          {translate('groups.report.prompt')}
        </Text>
        <View
          accessibilityRole={CONST.ROLE.RADIOGROUP}
          accessibilityLabel={translate('groups.report.title')}
          style={styles.groupSettingsCard}>
          {REASONS.map(option => (
            <GroupChoiceRow
              key={option.reason}
              title={translate(option.text)}
              isPicked={reason === option.reason}
              isDisabled={isSending}
              onPick={() => setReason(option.reason)}
              testID={`group-report-${option.reason.replace(/_/g, '-')}`}
            />
          ))}
        </View>
        <View style={styles.ph5}>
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
            testID="group-report-description"
          />
        </View>
      </ScrollView>
      <FixedFooter style={styles.pt3}>
        {!!errorKind && (
          <Text
            accessibilityRole="alert"
            style={[
              styles.groupRowDetail,
              styles.textAlignCenter,
              styles.textDanger,
              styles.mb3,
            ]}
            testID="group-report-error">
            {translate(getGroupErrorTextPath(errorKind))}
          </Text>
        )}
        <Button
          success
          large
          text={translate('reportUserScreen.submit')}
          onPress={submit}
          isLoading={isSending}
          isDisabled={!reason || isOffline}
          testID="group-report-submit"
        />
      </FixedFooter>
      <ConfirmModal
        success
        title={translate('reportUserScreen.successTitle')}
        prompt={translate('groups.report.successMessage')}
        confirmText={translate('common.ok')}
        // Never over another screen: its button closes this one.
        isVisible={isFocused ? isReceived : false}
        onConfirm={finish}
        onCancel={finish}
        shouldShowCancelButton={false}
      />
    </>
  );
}

GroupReportForm.displayName = 'GroupReportForm';

export default GroupReportForm;
