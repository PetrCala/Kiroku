import React, {useCallback, useMemo, useState} from 'react';
import type {StyleProp, TextStyle} from 'react-native';
import {View} from 'react-native';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import * as ErrorUtils from '@libs/ErrorUtils';
import LegalUrlUtils from '@libs/LegalUrlUtils';
import Button from './Button';
import CheckboxWithLabel from './CheckboxWithLabel';
import SafeAreaConsumer from './SafeAreaConsumer';
import ScrollView from './ScrollView';
import Text from './Text';
import TextLink from './TextLink';

type TermsScreenContentProps = {
  /** Heading text displayed above the description */
  title: string;

  /** Body copy under the heading. Defaults to the re-consent ("updated") wording. */
  description?: string;

  /** Called when the user confirms acceptance. May be async. */
  onAccept: () => Promise<void> | void;

  /**
   * When true, the component grows to fill its parent and pushes the
   * checkbox + Confirm button to the bottom. Default false (modal-friendly).
   */
  fillContainer?: boolean;
};

function TermsScreenContent({
  title,
  description,
  onAccept,
  fillContainer = false,
}: TermsScreenContentProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const [isChecked, setIsChecked] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const linkStyles = useMemo<StyleProp<TextStyle>>(
    () => [styles.textNormal, styles.link, styles.pv3],
    [styles],
  );

  const toggleIsChecked = () => {
    const newErrorText = !isChecked ? '' : translate('agreeToTerms.mustAgree');
    setIsChecked(!isChecked);
    setErrorText(newErrorText);
  };

  const onConfirm = useCallback(() => {
    (async () => {
      if (!isChecked) {
        setErrorText(translate('agreeToTerms.mustAgree'));
        return;
      }
      try {
        setIsSubmitting(true);
        await onAccept();
      } catch (error) {
        const appError = ErrorUtils.getAppError(undefined, error);
        setErrorText(appError.message);
      } finally {
        setIsSubmitting(false);
      }
    })();
  }, [isChecked, onAccept, translate]);

  const textBlock = (
    <>
      <Text style={[styles.textHeadlineH1]}>{title}</Text>
      <Text style={[styles.mv4, styles.textNormal]}>
        {description ?? translate('agreeToTerms.description')}
      </Text>
      <TextLink
        style={linkStyles}
        href={LegalUrlUtils.getLegalPageUrl(preferredLocale, 'terms')}
        forceExternal>
        {translate('common.termsOfService')}
      </TextLink>
      <TextLink
        style={linkStyles}
        href={LegalUrlUtils.getLegalPageUrl(preferredLocale, 'privacy')}
        forceExternal>
        {translate('common.privacyPolicy')}
      </TextLink>
    </>
  );

  const controls = (
    <>
      <CheckboxWithLabel
        label={translate('agreeToTerms.iHaveRead')}
        accessibilityLabel={translate('agreeToTerms.iHaveRead')}
        errorText={errorText}
        style={errorText ? styles.mb2 : styles.mb4}
        isChecked={isChecked}
        onInputChange={toggleIsChecked}
      />
      <Button
        large
        success
        pressOnEnter
        isLoading={isSubmitting}
        isDisabled={isSubmitting}
        onPress={onConfirm}
        text={translate('common.confirm')}
      />
    </>
  );

  if (fillContainer) {
    return (
      <SafeAreaConsumer>
        {({safeAreaPaddingBottomStyle}) => (
          <View style={[styles.flex1, styles.mt3, styles.mh5]}>
            <ScrollView
              style={[styles.flex1]}
              contentContainerStyle={styles.mb4}
              showsVerticalScrollIndicator={false}>
              {textBlock}
            </ScrollView>
            <View
              style={
                safeAreaPaddingBottomStyle.paddingBottom
                  ? safeAreaPaddingBottomStyle
                  : styles.pb5
              }>
              {controls}
            </View>
          </View>
        )}
      </SafeAreaConsumer>
    );
  }

  return (
    <View style={[styles.mt3, styles.mh5]}>
      <View style={styles.mb4}>{textBlock}</View>
      {controls}
    </View>
  );
}

TermsScreenContent.displayName = 'TermsScreenContent';

export default TermsScreenContent;
export type {TermsScreenContentProps};
