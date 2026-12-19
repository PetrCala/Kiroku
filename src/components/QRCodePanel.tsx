import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {StyleSheet, View} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import useTheme from '@hooks/useTheme';

/** The white margin around the code, which cameras need to find its edge. */
const QR_PANEL_PADDING = 12;

/** Share of the QR edge the Kiroku mark covers (safe at error correction H). */
const QR_LOGO_RATIO = 0.22;

const localStyles = StyleSheet.create({
  panel: {
    padding: QR_PANEL_PADDING,
    borderRadius: 14,
  },
  logo: {
    position: 'absolute',
  },
});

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
  const theme = useTheme();
  const logoSize = Math.round(size * QR_LOGO_RATIO);
  const logoOffset = QR_PANEL_PADDING + (size - logoSize) / 2;

  return (
    <View
      style={[localStyles.panel, {backgroundColor: theme.white}, style]}
      accessible
      accessibilityLabel={accessibilityLabel}
      testID={testID}>
      <QRCode value={value} size={size} ecl="H" />
      <View style={[localStyles.logo, {top: logoOffset, left: logoOffset}]}>
        <Icon src={KirokuIcons.LogoSplash} width={logoSize} height={logoSize} />
      </View>
    </View>
  );
}

QRCodePanel.displayName = 'QRCodePanel';

export default QRCodePanel;
export {QR_PANEL_PADDING};
export type {QRCodePanelProps};
