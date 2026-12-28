import React, {useEffect} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusCoin from '@components/Plus/PlusCoin';
import {PressableWithoutFeedback} from '@components/Pressable';
import Text from '@components/Text';
import {useIsHomeSeen} from '@hooks/useHomeLook';
import useLocalize from '@hooks/useLocalize';
import useNudge from '@hooks/useNudge';
import usePlus from '@hooks/usePlus';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import getPlusAdTexts from './getPlusAdTexts';
import openAdTarget from './openAdTarget';
import PlusAdPicture from './PlusAdPicture';

const COIN_SIZE = 92;
/** The icon has room around it: the cross itself is 14 wide. */
const CLOSE_ICON_SIZE = 17;

/**
 * Our own ad on Home, in the place the tip jar's card has while the plan is off
 * (docs/premium.md, 4). Usually nothing: when it comes up is up to `useNudge`.
 * It scrolls with Home, so it can't lie over the button that starts a session.
 */
function PlusHomeCardOfVisit() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {plan} = usePlus();
  const nudge = useNudge('HOME_CARD');

  const onShown = nudge?.onShown;
  useEffect(() => {
    onShown?.();
  }, [onShown]);

  if (!nudge) {
    return null;
  }
  const {id} = nudge.ad;
  const label = translate('plus.ads.label');
  const {title, text, button} = getPlusAdTexts(id, plan, translate);
  const open = () => {
    nudge.onOpen();
    openAdTarget(id, 'home_card');
  };

  return (
    <View style={styles.plusHomeCard} testID="plus-home-card">
      <View style={styles.plusHomeCardRow}>
        <View style={styles.plusHomeCardWords}>
          <Text style={styles.plusHomeCardLabel}>{label}</Text>
          <Text style={styles.plusAdTitle}>{title}</Text>
          <Text style={styles.plusHomeCardText}>{text}</Text>
          <Button
            success
            text={button}
            onPress={open}
            style={styles.alignSelfStart}
            innerStyles={styles.plusHomeCardButton}
            testID="plus-home-card-open"
          />
        </View>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={styles.plusHomeCardPicture}>
          {id === 'coin' ? (
            <View style={styles.plusHomeCardCoin}>
              <PlusCoin size={COIN_SIZE} />
            </View>
          ) : (
            <View style={styles.plusHomeCardTiles}>
              <PlusAdPicture id={id} />
            </View>
          )}
        </View>
      </View>
      <PressableWithoutFeedback
        accessibilityLabel={`${translate('common.close')}. ${label}`}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={nudge.onDismiss}
        style={[styles.iconTouchTarget, styles.plusHomeCardClose]}
        testID="plus-home-card-close">
        <View style={styles.plusHomeCardCloseDisc}>
          <Icon
            src={KirokuIcons.Close}
            width={CLOSE_ICON_SIZE}
            height={CLOSE_ICON_SIZE}
            fill={theme.text}
          />
        </View>
      </PressableWithoutFeedback>
    </View>
  );
}

PlusHomeCardOfVisit.displayName = 'PlusHomeCardOfVisit';

/**
 * As a session starts Home renders several times, and takes its content away and
 * puts it back. The card doesn't go along with either.
 */
function PlusHomeCard() {
  const isHomeSeen = useIsHomeSeen();
  return isHomeSeen ? <PlusHomeCardOfVisit /> : null;
}

PlusHomeCard.displayName = 'PlusHomeCard';

export default React.memo(PlusHomeCard);
