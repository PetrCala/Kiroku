import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusCoin from '@components/Plus/PlusCoin';
import {PressableWithFeedback} from '@components/Pressable';
import SessionScale from '@components/SessionScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import usePlusLab from '@hooks/usePlusLab';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import {hasSubscription} from '@libs/Plus/entitlement';
import getPlusNow from '@libs/Plus/time';
import {PALETTES} from '@libs/SessionColorPalettes';
import variables from '@styles/variables';
import ROUTES from '@src/ROUTES';
import {formatPlusDate, getPlusStore, getStoreName} from './plusTexts';

const COIN_SIZE = 44;

/** The brand's four colors, a quarter of the strip each. */
const {green, yellow, orange, red} = PALETTES.brand;
const BRAND_BLOCKS = [green, yellow, orange, red].map(color => ({
  color,
  units: 3,
}));

/**
 * Kiroku Plus at the top of Settings (docs/premium.md, 9.2). Its line says what
 * it is, or how the subscription stands. With the plan off it's there for
 * whoever has a subscription, so that they can still end it.
 */
function PlusBanner() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const {isPlanOn, hasPlus, state} = usePlus();
  const lab = usePlusLab();
  const {status, endsAt, neverEnds, willRenew} = state;
  const isMember = hasSubscription(state);

  if (!isPlanOn && !isMember) {
    return null;
  }

  const getLine = (): string => {
    const store = getPlusStore(state);
    if (status === 'grace_period') {
      return translate('plus.settings.paymentFailed');
    }
    if (status === 'paused' && store) {
      return translate('plus.member.paused', {
        store: getStoreName(store, translate),
      });
    }
    if (isMember && !hasPlus) {
      return translate('plus.member.manage');
    }
    if (hasPlus && neverEnds) {
      return translate('plus.member.neverEnds');
    }
    const now = getPlusNow(lab?.dayOffset);
    if (!hasPlus || endsAt === undefined || endsAt < now) {
      return translate('plus.settings.text');
    }
    const date = formatPlusDate(
      endsAt,
      now,
      DateUtils.getDateFnsLocale(preferredLocale),
    );
    if (!store) {
      return translate('plus.member.giftUntil', {date});
    }
    return translate(
      willRenew ? 'plus.settings.renews' : 'plus.settings.ends',
      {date},
    );
  };
  const line = getLine();
  const name = translate('plus.name');

  return (
    <PressableWithFeedback
      accessibilityLabel={`${name}. ${line}`}
      role="button"
      onPress={() =>
        Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('settings'))
      }
      wrapperStyle={styles.plusBanner}
      testID="plus-banner">
      <View style={styles.plusBannerRow}>
        <PlusCoin size={COIN_SIZE} />
        <View style={styles.flex1}>
          <Text style={styles.plusBannerTitle}>{name}</Text>
          <Text
            style={[
              styles.mutedTextLabel,
              status === 'grace_period' && styles.textDanger,
            ]}>
            {line}
          </Text>
        </View>
        <Icon
          src={KirokuIcons.ArrowRight}
          fill={theme.icon}
          width={variables.iconSizeNormal}
          height={variables.iconSizeNormal}
        />
      </View>
      <SessionScale
        blocks={BRAND_BLOCKS}
        units={12}
        cardRadius={variables.componentBorderRadiusLarge}
      />
    </PressableWithFeedback>
  );
}

PlusBanner.displayName = 'PlusBanner';

export default PlusBanner;
