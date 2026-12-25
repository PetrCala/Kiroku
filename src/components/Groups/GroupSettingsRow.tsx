import React from 'react';
import type {ReactNode} from 'react';
import {ActivityIndicator, View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Switch from '@components/Switch';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type IconAsset from '@src/types/utils/IconAsset';

type RowProps = {
  title: string;

  icon: IconAsset;

  /** What it does or what came of it, under the title */
  detail?: string;

  /** Why the last try didn't go through, if it didn't */
  errorText?: string;

  isDisabled?: boolean;

  /** Whether the server is being asked */
  isBusy?: boolean;

  testID: string;
};

type GroupSettingsRowProps = RowProps & {
  onPress: () => void;

  /** Whether it leads to another screen, which an arrow says */
  isLink?: boolean;

  /** Whether it takes something away for good */
  isDanger?: boolean;
};

type GroupSettingsSwitchProps = RowProps & {
  isOn: boolean;
  onToggle: (isOn: boolean) => void;

  /** Where to go when it can't be switched here */
  children?: ReactNode;
};

type RowTextProps = Pick<
  RowProps,
  'title' | 'icon' | 'detail' | 'errorText' | 'testID'
> & {
  isDanger?: boolean;
  children?: ReactNode;
};

/** The icon and the texts, the same in both kinds of row. */
function RowText({
  title,
  icon,
  detail,
  errorText,
  testID,
  isDanger = false,
  children,
}: RowTextProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  return (
    <>
      <Icon
        src={icon}
        width={variables.iconSizeNormal}
        height={variables.iconSizeNormal}
        fill={isDanger ? theme.danger : theme.icon}
      />
      <View style={[styles.flex1, styles.gap1]}>
        <Text style={[styles.headerText, isDanger && styles.textDanger]}>
          {title}
        </Text>
        {!!detail && (
          <Text style={styles.mutedTextLabel} testID={`${testID}-detail`}>
            {detail}
          </Text>
        )}
        {!!errorText && (
          <Text
            accessibilityRole="alert"
            style={styles.textLabelError}
            testID={`${testID}-error`}>
            {errorText}
          </Text>
        )}
        {children}
      </View>
    </>
  );
}

/** A row of a group's settings that does something or leads somewhere. */
function GroupSettingsRow({
  title,
  icon,
  detail,
  errorText,
  isDisabled = false,
  isBusy = false,
  testID,
  onPress,
  isLink = false,
  isDanger = false,
}: GroupSettingsRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  const renderEnd = () => {
    if (isBusy) {
      return <ActivityIndicator size="small" color={theme.spinner} />;
    }
    return isLink ? (
      <Icon
        src={KirokuIcons.ArrowRight}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.icon}
      />
    ) : null;
  };

  return (
    <PressableWithFeedback
      // A link's detail is what's set behind it.
      accessibilityLabel={isLink && detail ? `${title}, ${detail}` : title}
      accessibilityRole={CONST.ROLE.BUTTON}
      accessibilityState={{busy: isBusy}}
      disabled={isDisabled || isBusy}
      onPress={onPress}
      hoverStyle={styles.hoveredComponentBG}
      style={[
        styles.groupSettingsRow,
        isDisabled && !isBusy && styles.opacitySemiTransparent,
      ]}
      testID={testID}>
      <RowText
        title={title}
        icon={icon}
        detail={detail}
        errorText={errorText}
        isDanger={isDanger}
        testID={testID}
      />
      {renderEnd()}
    </PressableWithFeedback>
  );
}

/** A row of a group's settings with a switch. */
function GroupSettingsSwitch({
  title,
  icon,
  detail,
  errorText,
  isDisabled = false,
  isBusy = false,
  testID,
  isOn,
  onToggle,
  children,
}: GroupSettingsSwitchProps) {
  const styles = useThemeStyles();
  return (
    <View style={styles.groupSettingsRow} testID={testID}>
      <RowText
        title={title}
        icon={icon}
        detail={detail}
        errorText={errorText}
        testID={testID}>
        {children}
      </RowText>
      <Switch
        accessibilityLabel={title}
        isOn={isOn}
        onToggle={onToggle}
        disabled={isDisabled || isBusy}
      />
    </View>
  );
}

GroupSettingsRow.displayName = 'GroupSettingsRow';
GroupSettingsSwitch.displayName = 'GroupSettingsSwitch';

export default GroupSettingsRow;
export {GroupSettingsSwitch};
