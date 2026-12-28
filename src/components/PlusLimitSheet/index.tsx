import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Modal from '@components/Modal';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import getPlusLimitTexts from './getPlusLimitTexts';
import type {PlusSheetFeature} from './getPlusLimitTexts';
import PlusLimitPicture from './PlusLimitPicture';

type PlusLimitSheetProps = {
  feature: PlusSheetFeature;

  /** How many there can be without Plus. 0 for something that's all Plus */
  limit: number;

  isVisible: boolean;

  /** "Not now", a tap beside the sheet, Android's back button */
  onClose: () => void;

  /** They want to see the plan */
  onSeePlus: () => void;
};

/**
 * What somebody gets when they tap something that takes Kiroku Plus
 * (docs/premium.md, 4): which limit it is, what Plus does about it, and a way on.
 * One sheet for every limit. It only ever answers a tap, so it has no pace and
 * nobody has to be spared it, and nothing on the way to logging a drink opens it.
 *
 * Use it through `usePlusLimitSheet`, which also goes on with what they wanted
 * once they have Plus.
 */
function PlusLimitSheet({
  feature,
  limit,
  isVisible,
  onClose,
  onSeePlus,
}: PlusLimitSheetProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {plan} = usePlus();
  const preferences = useCurrentUserPreferences();
  const {title, text} = getPlusLimitTexts(
    feature,
    {
      limit,
      plan,
      hasOwnPalette: !!preferences?.custom_session_color_palette,
    },
    translate,
  );

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      innerContainerStyle={styles.plusLimitSheet}>
      <View style={styles.plusLimitSheetHandle} />
      {/* With large text on a short phone it's taller than the screen. */}
      <ScrollView
        bounces={false}
        contentContainerStyle={styles.plusLimitSheetContent}
        testID={`plus-limit-sheet-${feature}`}>
        <PlusLimitPicture feature={feature} />
        <Text
          role={CONST.ROLE.HEADING}
          style={[styles.textHeadlineH1, styles.textAlignCenter, styles.mh2]}>
          {title}
        </Text>
        <Text style={styles.plusLimitSheetText}>{text}</Text>
        <Button
          large
          success
          text={translate('plus.limits.seePlus')}
          onPress={onSeePlus}
          testID="plus-limit-see-plus"
        />
        <Button
          large
          text={translate('plus.limits.notNow')}
          onPress={onClose}
          innerStyles={styles.bgTransparent}
          testID="plus-limit-not-now"
        />
      </ScrollView>
    </Modal>
  );
}

PlusLimitSheet.displayName = 'PlusLimitSheet';

export default PlusLimitSheet;
export type {PlusLimitSheetProps};
