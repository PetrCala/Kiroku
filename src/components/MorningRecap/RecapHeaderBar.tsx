import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import RecapOpeningPart from './RecapOpeningPart';
import type {RecapOpeningDrive} from './RecapOpeningPart';

const BACK_ICON_SIZE = 16;
const CLOSE_ICON_SIZE = 14;

type RecapHeaderBarProps = {
  /** In small capitals: "Last night" */
  kicker: string;

  /** Left out where there's nothing to go back to. The button then isn't there. */
  onBack?: () => void;

  onClose: () => void;

  /** While the recap opens, which brings the kicker in */
  drive?: RecapOpeningDrive;
};

/** The ways out of the recap. Every state it can be in has the cross. */
function RecapHeaderBar({kicker, onBack, onClose, drive}: RecapHeaderBarProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View style={styles.recapHeaderBar}>
      {!!onBack && (
        <PressableWithFeedback
          onPress={onBack}
          role={CONST.ROLE.BUTTON}
          accessibilityLabel={translate('common.back')}
          style={styles.recapHeaderButton}
          wrapperStyle={styles.recapHeaderBack}
          testID="recap-back">
          <Icon
            src={KirokuIcons.BackArrow}
            width={BACK_ICON_SIZE}
            height={BACK_ICON_SIZE}
            fill={theme.textSupporting}
          />
        </PressableWithFeedback>
      )}
      <RecapOpeningPart part="kicker" drive={drive} style={styles.flex1}>
        <Text numberOfLines={1} style={styles.microCapsLabel}>
          {kicker}
        </Text>
      </RecapOpeningPart>
      <PressableWithFeedback
        onPress={onClose}
        role={CONST.ROLE.BUTTON}
        accessibilityLabel={translate('morningRecap.close')}
        style={styles.recapHeaderButton}
        testID="recap-close">
        <Icon
          src={KirokuIcons.Close}
          width={CLOSE_ICON_SIZE}
          height={CLOSE_ICON_SIZE}
          fill={theme.textSupporting}
        />
      </PressableWithFeedback>
    </View>
  );
}

RecapHeaderBar.displayName = 'RecapHeaderBar';

export default RecapHeaderBar;
