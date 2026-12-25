import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusCoin from '@components/Plus/PlusCoin';
import {PressableWithoutFeedback} from '@components/Pressable';
import SessionScale, {FULL_SCALE_UNITS} from '@components/SessionScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {PlusAdId} from '@libs/Plus/plan';
import {PALETTES} from '@libs/SessionColorPalettes';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import getPlusAdTexts from './getPlusAdTexts';

/** The icon has room around it: the cross itself is 14 wide. */
const CLOSE_ICON_SIZE = 17;

const {green, yellow, orange, red} = PALETTES.brand;

/**
 * The strip that ends the card, as wide as it is. It's nobody's night: only the
 * shape of one, in the brand's colours.
 */
const STRIP = [
  {units: 1.1, color: green},
  {units: 1.9, color: yellow},
  {units: 1.9, color: yellow},
  {units: 1.9, color: orange},
  {units: 1.1, color: yellow},
  {units: 2.2, color: orange},
  {units: 1.9, color: red},
];

type PlusFeedCardProps = {
  id: PlusAdId;

  /** They tapped its button */
  onOpen: () => void;

  /** They closed it */
  onClose: () => void;
};

/**
 * Our own ad between two sessions of the feed (docs/premium.md, 4). It has the
 * shape of the cards around it, with the coin where a face would be and "Our
 * own ad" where the night's name would. Unlike theirs it isn't one big button:
 * only its button opens anything.
 */
function PlusFeedCard({id, onOpen, onClose}: PlusFeedCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {plan} = usePlus();
  const label = translate('plus.ads.label');
  const {title, text, button} = getPlusAdTexts(id, plan, translate);

  return (
    <View style={styles.sessionFeedCard} testID="plus-feed-card">
      <View
        accessible
        accessibilityLabel={`${label}. ${translate('plus.name')}`}
        style={styles.sessionFeedWho}>
        <PlusCoin size={variables.avatarSizeNormal} />
        <View style={styles.flex1}>
          <Text style={[styles.textNormal, styles.textStrong]}>
            {translate('plus.name')}
          </Text>
          <Text style={styles.mutedTextLabel}>{label}</Text>
        </View>
      </View>
      <View style={styles.plusFeedCardWords}>
        <Text style={styles.plusFeedCardText}>{`${title} ${text}`}</Text>
        <Button
          text={button}
          onPress={onOpen}
          innerStyles={styles.plusFeedCardButton}
          testID="plus-feed-card-open"
        />
      </View>
      <SessionScale
        blocks={STRIP}
        units={FULL_SCALE_UNITS}
        cardRadius={styles.sessionFeedCard.borderRadius}
      />
      <PressableWithoutFeedback
        accessibilityLabel={`${translate('common.close')}. ${label}`}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onClose}
        style={styles.sessionFeedMenuButton}
        testID="plus-feed-card-close">
        <Icon
          src={KirokuIcons.Close}
          width={CLOSE_ICON_SIZE}
          height={CLOSE_ICON_SIZE}
          fill={theme.icon}
        />
      </PressableWithoutFeedback>
    </View>
  );
}

PlusFeedCard.displayName = 'PlusFeedCard';

export default PlusFeedCard;
