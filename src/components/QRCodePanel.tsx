import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import variables from '@styles/variables';

/** Share of the QR edge the Kiroku mark covers (safe at error correction H). */
const QR_LOGO_RATIO = 0.22;

type QRCodePanelProps = {
  /** What the code encodes: a link */
  value: string;

  /** The edge of the code itself, without the white margin */
  size: number;

  /** What a screen reader says the code is */
  accessibilityLabel: string;

  /** Where the panel sits */
  style?: StyleProp<ViewStyle>;

  /** For tests */
  testID?: string;
};

/**
 * A Kiroku QR code: dark modules on a white margin whatever the theme, which
 * phone cameras read most reliably, with the Kiroku mark in the middle. Error
 * correction H keeps the code readable under the mark. Every QR code in the
 * app looks like this one, so people learn to point their camera at it.
 */
function QRCodePanel({
  value,
  size,
  accessibilityLabel,
  style,
  testID,
}: QRCodePanelProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const logoSize = Math.round(size * QR_LOGO_RATIO);
  const logoOffset = variables.qrCodePanelPadding + (size - logoSize) / 2;

  return (
    <View
      style={[styles.qrCodePanel, style]}
      accessible
      accessibilityLabel={accessibilityLabel}
      testID={testID}>
      <QRCode value={value} size={size} ecl="H" />
      <View
        style={[
          styles.pAbsolute,
          StyleUtils.getTop(logoOffset),
          StyleUtils.getLeft(logoOffset),
        ]}>
        <Icon src={KirokuIcons.LogoSplash} width={logoSize} height={logoSize} />
      </View>
    </View>
  );
}

QRCodePanel.displayName = 'QRCodePanel';

export default QRCodePanel;
export type {QRCodePanelProps};
