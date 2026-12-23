import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import Button from '@components/Button';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {normalizeJoinCode} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

/**
 * Room for a code typed with a space or a dash in the middle (`K7Q X2M`,
 * `K7Q-X2M`), which `normalizeJoinCode` drops.
 */
const MAX_TYPED_LENGTH = CONST.SHARED_SESSION.JOIN_CODE_LENGTH + 4;

const localStyles = StyleSheet.create({
  content: {
    maxWidth: 420,
  },
  // The code reads like the one under the QR code: big, spaced, centred.
  codeInput: {
    fontSize: variables.joinSessionCodeInputFontSize,
    letterSpacing: 4,
    textAlign: 'center',
  },
});

/**
 * Type a shared session's code by hand (RFC §7.1), for when scanning the QR
 * code or opening the link isn't possible, such as after installing the app.
 * Lowercase, spaces and dashes are fine. A code of the right shape opens the
 * Join screen, which looks it up; one that can't be a code says so here.
 * Reached from the Friends tab, behind `SHARED_SESSIONS`.
 */
function JoinSessionCodeScreen() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isEnabled = useSharedSessionsEnabled();
  const [typed, setTyped] = useState('');
  const [isInvalid, setIsInvalid] = useState(false);

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const typedLength = typed.replace(/[\s-]/g, '').length;
  const canSubmit = typedLength >= CONST.SHARED_SESSION.JOIN_CODE_LENGTH;

  const submit = () => {
    const code = normalizeJoinCode(typed);
    if (!code) {
      setIsInvalid(true);
      return;
    }
    Navigation.navigate(ROUTES.SHARED_SESSION_JOIN.getRoute(code));
  };

  return (
    <ScreenWrapper
      testID={JoinSessionCodeScreen.displayName}
      shouldEnableMaxHeight>
      <HeaderWithBackButton
        title={translate('sharedSessionJoin.title')}
        onBackButtonPress={() => Navigation.goBack()}
        shouldAlignTitleStart
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          styles.p5,
        ]}>
        <View style={[styles.w100, localStyles.content]}>
          <Text style={[styles.textNormal, styles.mb5]}>
            {translate('sharedSessionJoin.code.hint')}
          </Text>
          <TextInput
            label={translate('sharedSessionJoin.code.label')}
            accessibilityLabel={translate('sharedSessionJoin.code.label')}
            value={typed}
            onChangeText={text => {
              setTyped(text);
              setIsInvalid(false);
            }}
            onSubmitEditing={() => {
              if (canSubmit) {
                submit();
              }
            }}
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            maxLength={MAX_TYPED_LENGTH}
            returnKeyType="go"
            inputStyle={localStyles.codeInput}
            errorText={
              isInvalid
                ? translate('sharedSessionJoin.code.invalid')
                : undefined
            }
            testID="shared-session-code-input"
          />
          <Button
            success
            large
            text={translate('common.continue')}
            onPress={submit}
            isDisabled={!canSubmit}
            pressOnEnter
            style={[styles.w100, styles.mt5]}
            testID="shared-session-code-continue"
          />
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

JoinSessionCodeScreen.displayName = 'JoinSessionCodeScreen';

export default JoinSessionCodeScreen;
