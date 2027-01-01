import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {RELEASE_NOTES} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import {useFirebase} from '@context/global/FirebaseContext';

type WhatsNewTestRowProps = {
  /** Close the test tools, which lie over the screen */
  onClose: () => void;
};

/**
 * Opens the screen of a big release for any version whose notes are in the build,
 * whether it would open by itself or not (docs/whats-new.md, 5.6). What the
 * account has seen stays as it is. Nobody signed in, no row: the screen has a
 * place only over the signed-in app.
 */
function WhatsNewTestRow({onClose}: WhatsNewTestRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const open = (notes: ReleaseNotes) => {
    onClose();
    WhatsNewOpening.openForTest(notes);
  };

  if (!auth.currentUser) {
    return null;
  }
  return (
    <View style={styles.gap2}>
      <Text style={[styles.textNormal, styles.textStrong]}>
        {translate('testTools.whatsNew.title')}
      </Text>
      <Text style={styles.textMicroSupporting}>
        {translate('testTools.whatsNew.description')}
      </Text>
      <View style={[styles.flexRow, styles.flexWrap, styles.gap2]}>
        {RELEASE_NOTES.map(notes => (
          <Button
            key={notes.version}
            small
            text={notes.version}
            onPress={() => open(notes)}
            testID={`test-tools-whats-new-${notes.version}`}
          />
        ))}
      </View>
    </View>
  );
}

WhatsNewTestRow.displayName = 'WhatsNewTestRow';

export default WhatsNewTestRow;
