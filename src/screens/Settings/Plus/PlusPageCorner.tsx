import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import ROUTES from '@src/ROUTES';

/** From the status bar to the control in the corner. */
const CORNER_TOP = 14;

type PlusPageCornerProps = {
  /** An offer is closed with an X, and a place is left with an arrow. */
  isOffer: boolean;
};

/** The way out of the page of Kiroku Plus. In every state of it, from the start. */
function PlusPageCorner({isOffer}: PlusPageCornerProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();

  return (
    <PressableWithFeedback
      accessibilityLabel={translate(isOffer ? 'common.close' : 'common.back')}
      role="button"
      onPress={() => Navigation.goBack(ROUTES.SETTINGS)}
      wrapperStyle={[
        styles.plusCorner,
        StyleUtils.getTop(insets.top + CORNER_TOP),
        isOffer ? styles.plusCornerRight : styles.plusCornerLeft,
      ]}
      style={styles.plusCornerButton}>
      <View style={styles.plusCornerDisc}>
        <Icon
          src={isOffer ? KirokuIcons.Close : KirokuIcons.BackArrow}
          fill={theme.text}
          width={variables.iconSizeSmall}
          height={variables.iconSizeSmall}
        />
      </View>
    </PressableWithFeedback>
  );
}

PlusPageCorner.displayName = 'PlusPageCorner';

export default PlusPageCorner;
