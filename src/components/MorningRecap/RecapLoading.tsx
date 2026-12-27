import React from 'react';
import {View} from 'react-native';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import RecapHeaderBar from './RecapHeaderBar';

type RecapLoadingProps = {
  onClose: () => void;
};

/** Until the night is read from the device. Offline that may be never. */
function RecapLoading({onClose}: RecapLoadingProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View style={[styles.flex1, styles.recapBody]}>
      <RecapHeaderBar
        kicker={translate('morningRecap.lastNight')}
        onClose={onClose}
      />
      <View style={styles.flex1}>
        <FullScreenLoadingIndicator style={styles.bgTransparent} />
      </View>
    </View>
  );
}

RecapLoading.displayName = 'RecapLoading';

export default RecapLoading;
