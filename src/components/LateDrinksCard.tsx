import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getLateDrinkOffer} from '@libs/LateDrinks';
import type {LateDrinkOffer} from '@libs/LateDrinks';
import Navigation from '@libs/Navigation/Navigation';
import {sumEntryCounts} from '@libs/SessionEntries';
import {discardLateDrinks, saveLateDrinks} from '@userActions/LateDrinks';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import Button from './Button';
import ConfirmModal from './ConfirmModal';
import Icon from './Icon';
import * as KirokuIcons from './Icon/KirokuIcons';
import {PressableWithFeedback} from './Pressable';
import Text from './Text';

const DISCARD_ICON_SIZE = 12;

/**
 * Drinks the user logged in a shared session that had ended too long before
 * (RFC §6), offered as a session of their own. They are nowhere else by now, so
 * the offer stays on Home until it is answered, and letting them go asks first.
 * One compact row like an invite's, and one shared session's drinks at a time.
 *
 * Renders nothing while shared sessions are off or no drink came too late.
 */
function LateDrinksCard() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const isEnabled = useSharedSessionsEnabled();
  const [rejections] = useOnyx(ONYXKEYS.SESSION_OP_REJECTIONS);
  // The offer being let go, as it was when asked about: a drink that comes
  // while the question is up isn't part of the answer.
  const [discarding, setDiscarding] = useState<LateDrinkOffer | null>(null);
  const offer = isEnabled
    ? getLateDrinkOffer(rejections, auth.currentUser?.uid)
    : undefined;

  if (!isEnabled) {
    return null;
  }

  const save = (taken: LateDrinkOffer) => {
    saveLateDrinks(taken).then(sessionId => {
      if (!sessionId) {
        return;
      }
      Navigation.navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId));
    });
  };

  const renderOffer = (current: LateDrinkOffer) => (
    <View
      style={[
        styles.mt2,
        styles.cardSoftBG,
        styles.br3,
        styles.p3,
        styles.flexRow,
        styles.alignItemsCenter,
      ]}
      testID="late-drinks-card">
      <View style={[styles.flex1, styles.mr2]}>
        <Text
          style={[styles.textLabelSupporting, styles.textStrong, styles.mb1]}
          numberOfLines={2}>
          {translate('lateDrinks.title')}
        </Text>
        <Text numberOfLines={3}>
          {translate('lateDrinks.offer', {
            count: sumEntryCounts(current.drinks),
          })}
        </Text>
      </View>
      <PressableWithFeedback
        accessibilityLabel={translate('lateDrinks.discardLabel')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => setDiscarding(current)}
        // The round button is smaller than a finger; pad its touch area to 44.
        shouldUseAutoHitSlop
        testID="late-drinks-discard"
        style={[
          styles.roundDeclineButton,
          styles.alignItemsCenter,
          styles.justifyContentCenter,
        ]}>
        <Icon
          src={KirokuIcons.Close}
          width={DISCARD_ICON_SIZE}
          height={DISCARD_ICON_SIZE}
          fill={theme.icon}
        />
      </PressableWithFeedback>
      <Button
        success
        small
        text={translate('lateDrinks.save')}
        onPress={() => save(current)}
        style={styles.ml2}
        testID="late-drinks-save"
      />
    </View>
  );

  return (
    <>
      {offer ? renderOffer(offer) : null}
      {/* Outlives the card, which goes with the answer, so it can close. */}
      <ConfirmModal
        isVisible={!!discarding}
        title={translate('lateDrinks.discardTitle')}
        prompt={translate('lateDrinks.discardPrompt')}
        confirmText={translate('lateDrinks.discard')}
        cancelText={translate('common.cancel')}
        danger
        onConfirm={() => {
          if (discarding) {
            discardLateDrinks(discarding);
          }
          setDiscarding(null);
        }}
        onCancel={() => setDiscarding(null)}
      />
    </>
  );
}

LateDrinksCard.displayName = 'LateDrinksCard';

export default LateDrinksCard;
