import React, {useImperativeHandle, useState} from 'react';
import type {Ref} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getGroupNameProblem} from '@libs/GroupUtils';
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {GroupIconKey} from '@src/types/onyx';
import GroupIconPicker from './GroupIconPicker';
import GroupTile from './GroupTile';

type GroupFormValues = {
  /** The name, as typed */
  name: string;

  /** The picture, if another one was picked */
  pickedIcon: GroupIconKey | undefined;
};

type GroupFormHandle = {
  /** Press the button for them */
  submit: () => void;
};

type GroupFormProps = {
  ref?: Ref<GroupFormHandle>;

  /** The name it opens with */
  initialName: string;

  /** The key of the picture it opens with. May be one this app doesn't know */
  initialIcon: string;

  /** What the button says */
  submitText: string;

  /** Said when it fails and the reason isn't known */
  failureText: TranslationPaths;

  /** Sends it. The form waits for it, and says why if it's refused */
  onSubmit: (values: GroupFormValues) => Promise<void>;
};

/**
 * A group's name and picture (docs/groups.md, 4.2): the form of a new group and
 * of one that's there. The tile on top is what everybody will see.
 */
function GroupForm({
  ref,
  initialName,
  initialIcon,
  submitText,
  failureText,
  onSubmit,
}: GroupFormProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const [name, setName] = useState(initialName);
  const [pickedIcon, setPickedIcon] = useState<GroupIconKey>();
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  const icon = pickedIcon ?? initialIcon;
  const nameProblem = getGroupNameProblem(name);
  const getNameError = (): string => {
    // A name that's too long is said while it's typed. An empty field, or a word
    // that's only half there, isn't a mistake yet.
    if (nameProblem === 'too_long') {
      return translate('groups.create.nameError.tooLong', {
        count: CONST.GROUP.NAME_MAX_LENGTH,
      });
    }
    if (nameProblem === 'empty' && wasSubmitted) {
      return translate('groups.create.nameError.empty');
    }
    // The server's list of words can know more than the app's.
    const isProfane =
      (nameProblem === 'profanity' && wasSubmitted) ||
      errorKind === 'profanity';
    return isProfane ? translate('groups.create.nameError.profanity') : '';
  };

  const changeName = (text: string) => {
    setName(text);
    setErrorKind(undefined);
  };

  const submit = () => {
    if (isSending || isOffline) {
      return;
    }
    setWasSubmitted(true);
    setErrorKind(undefined);
    if (nameProblem) {
      return;
    }
    setIsSending(true);
    onSubmit({name, pickedIcon})
      .catch((error: unknown) => setErrorKind(getGroupErrorKind(error)))
      .finally(() => setIsSending(false));
  };
  useImperativeHandle(ref, () => ({submit}));

  return (
    <>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          styles.ph5,
          styles.pt2,
          styles.pb5,
        ]}>
        <View style={[styles.w100, styles.narrowColumn, styles.groupForm]}>
          <View style={styles.alignItemsCenter}>
            <GroupTile icon={icon} name={name} size={72} />
          </View>
          <TextInput
            label={translate('groups.create.nameLabel')}
            accessibilityLabel={translate('groups.create.nameLabel')}
            value={name}
            onChangeText={changeName}
            onSubmitEditing={submit}
            errorText={getNameError()}
            returnKeyType="done"
            testID="group-name"
          />
          <View style={styles.gap2}>
            <Text
              accessibilityRole="header"
              style={[styles.mutedTextLabel, styles.textStrong]}>
              {translate('groups.create.pictureLabel')}
            </Text>
            <GroupIconPicker
              value={icon}
              onChange={setPickedIcon}
              label={translate('groups.create.pictureLabel')}
            />
          </View>
        </View>
      </ScrollView>
      <FixedFooter style={styles.pt3}>
        {!!errorKind && errorKind !== 'profanity' && (
          <Text
            accessibilityRole="alert"
            style={[styles.textLabelError, styles.textAlignCenter, styles.mb3]}
            testID="group-form-error">
            {translate(getGroupErrorTextPath(errorKind, failureText))}
          </Text>
        )}
        <Button
          success
          large
          text={submitText}
          onPress={submit}
          isLoading={isSending}
          isDisabled={isOffline}
          testID="group-form-submit"
        />
      </FixedFooter>
    </>
  );
}

GroupForm.displayName = 'GroupForm';

export default GroupForm;
export type {GroupFormHandle, GroupFormValues};
