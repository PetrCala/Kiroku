import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type StatisticsSheetProps = {
  isVisible: boolean;
  title: string;

  /** What the list adds up to. */
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  testID: string;
};

/** The frame of everything that opens from the Statistics screen. */
function StatisticsSheet({
  isVisible,
  title,
  subtitle,
  onClose,
  children,
  testID,
}: StatisticsSheetProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      // The list has the room for the home indicator in it (`statsSheetList`),
      // so that its rows scroll under and aren't cut off above an empty strip.
      shouldUseModalPaddingStyle={false}
      shouldUseGlassBackground>
      {/* A modal is a window of its own on Android, where gestures need their
          own root. Without it the bars of a drink couldn't be read. */}
      <GestureHandlerRootView style={styles.statsSheet} testID={testID}>
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.ph4,
            styles.mb2,
          ]}>
          <View style={[styles.flex1, styles.mr2]}>
            <Text style={styles.textHeadline} numberOfLines={2}>
              {title}
            </Text>
            {!!subtitle && <Text style={styles.statsNote}>{subtitle}</Text>}
          </View>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            role={CONST.ROLE.BUTTON}
            onPress={onClose}
            style={styles.statsSheetClose}>
            <Icon src={KirokuIcons.Close} fill={theme.icon} />
          </PressableWithFeedback>
        </View>
        {children}
      </GestureHandlerRootView>
    </Modal>
  );
}

StatisticsSheet.displayName = 'StatisticsSheet';

export default StatisticsSheet;
