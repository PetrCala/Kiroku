import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusPerkIcon from '@components/Plus/PlusPerkIcon';
import type {PlusPerkPicture} from '@components/Plus/PlusPerkIcon';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import usePlusLab from '@hooks/usePlusLab';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import {getOwnStore} from '@libs/Plus/ownStore';
import getPlusNow from '@libs/Plus/time';
import {resolvePalette} from '@libs/SessionColorPalettes';
import variables from '@styles/variables';
import {openManagePlus} from '@userActions/Subscriptions';
import ROUTES from '@src/ROUTES';
import type {Route} from '@src/ROUTES';
import PlusNoticeText from './PlusNoticeText';
import PlusPageLayout from './PlusPageLayout';
import {formatPlusDate, getPlusStore, getStoreName} from './plusTexts';
import type {PlusPurchase} from './usePlusPurchase';

type PlusMemberProps = {purchase: PlusPurchase};

type MemberLink = {picture: PlusPerkPicture; label: string; route: Route};

/** The way to what they pay for. Nothing while the plan is off or without Plus. */
function MemberLinks() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isPlanOn, hasPlus} = usePlus();
  const hasCrews = useGroupsEnabled();

  if (!isPlanOn || !hasPlus) {
    return null;
  }
  const links: MemberLink[] = [
    {
      picture: 'palettes',
      label: translate('plus.member.wearPalette'),
      route: ROUTES.SETTINGS_COLOR_PALETTE,
    },
    {
      picture: 'ownPalette',
      label: translate('plus.member.mixPalette'),
      route: ROUTES.SETTINGS_COLOR_PALETTE_CUSTOM,
    },
    ...(hasCrews
      ? [
          {
            picture: 'crews' as const,
            label: translate('plus.member.startCrew'),
            route: ROUTES.GROUP_CREATE,
          },
        ]
      : []),
  ];
  return (
    <View style={[styles.plusCard, styles.mb4]}>
      {links.map(({picture, label, route}, index) => (
        <PressableWithFeedback
          key={route}
          accessibilityLabel={label}
          role="button"
          onPress={() => Navigation.navigate(route)}
          style={[styles.plusLinkRow, index > 0 && styles.plusHairline]}>
          <PlusPerkIcon picture={picture} />
          <Text style={[styles.textStrong, styles.flex1]}>{label}</Text>
          <Icon
            src={KirokuIcons.ArrowRight}
            fill={theme.icon}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
          />
        </PressableWithFeedback>
      ))}
    </View>
  );
}

MemberLinks.displayName = 'MemberLinks';

/**
 * The page of Kiroku Plus for somebody who has it: a place, not an offer
 * (docs/premium.md, 9.1). It says how the subscription stands, leads to what
 * they pay for, and to the store where it's ended. The last also for a
 * subscription that gives nothing now but isn't called over by the store.
 */
function PlusMember({purchase}: PlusMemberProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const {state} = usePlus();
  const lab = usePlusLab();
  const palette = useCurrentUserPreferences()?.session_color_palette;
  const [isStoreMissing, setIsStoreMissing] = useState(false);

  const {status, endsAt, neverEnds, willRenew, hasPlus, hasServerPlus} = state;
  const ownStore = getOwnStore();
  const store = getPlusStore(state);
  const storeName = store && getStoreName(store, translate);
  const now = getPlusNow(lab?.dayOffset);
  const date =
    endsAt === undefined
      ? undefined
      : formatPlusDate(
          endsAt,
          now,
          DateUtils.getDateFnsLocale(preferredLocale),
        );
  const isPaymentFailed = status === 'grace_period' && !!storeName;

  const getStanding = (): string | undefined => {
    if (status === 'paused' && storeName) {
      return translate('plus.member.paused', {store: storeName});
    }
    if (neverEnds) {
      return translate('plus.member.neverEnds');
    }
    if (date && !hasPlus) {
      return translate('plus.member.ended', {date});
    }
    // A renewal we haven't heard about yet. A day that's over says nothing.
    if (!date || endsAt === undefined || endsAt < now) {
      return undefined;
    }
    if (!storeName) {
      return translate('plus.member.giftUntil', {date});
    }
    if (!willRenew) {
      return translate('plus.member.ends', {date});
    }
    return translate('plus.member.renews', {
      date,
      store: storeName,
      // Another store has another price.
      price: store === ownStore ? purchase.offering?.price : undefined,
    });
  };
  const standing = getStanding();
  const isElsewhere = !!ownStore && !!store && store !== ownStore;
  const isOnItsWay = hasPlus && !hasServerPlus;
  // How their purchase stood before they had it.
  const isOldNews =
    purchase.notice?.text === 'plus.page.stillReaching' ||
    purchase.notice?.text === 'plus.page.pending';

  const manage = () => {
    openManagePlus(store).then(isOpened => setIsStoreMissing(!isOpened));
  };

  return (
    <PlusPageLayout
      isOffer={false}
      title={translate(hasPlus ? 'plus.member.title' : 'plus.name')}
      palette={resolvePalette(palette)}
      testID="PlusScreen">
      {isPaymentFailed ? (
        <PressableWithFeedback
          accessibilityLabel={translate('plus.member.paymentFailed', {
            store: storeName,
          })}
          role="button"
          onPress={manage}
          style={styles.plusWarning}
          testID="plus-payment-failed">
          <Icon
            src={KirokuIcons.DotIndicator}
            fill={theme.danger}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
          />
          <Text style={[styles.textStrong, styles.flex1]}>
            {translate('plus.member.paymentFailed', {store: storeName})}
          </Text>
          <Icon
            src={KirokuIcons.ArrowRight}
            fill={theme.icon}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
          />
        </PressableWithFeedback>
      ) : (
        <Text style={styles.plusSubtitle} testID="plus-standing">
          {standing}
        </Text>
      )}
      <PlusNoticeText
        notice={isOldNews ? undefined : purchase.notice}
        style={styles.plusNoticeInPage}
      />
      {!!isOnItsWay && (
        <Text style={[styles.plusNotice, styles.plusNoticeInPage]}>
          {translate('plus.page.stillReaching')}
        </Text>
      )}
      <MemberLinks />
      {!!storeName && (
        <Button
          text={translate('plus.member.manage')}
          onPress={manage}
          innerStyles={styles.plusSecondaryButton}
        />
      )}
      {!!purchase.isSoldHere && (
        <Button
          isLoading={purchase.activity === 'restoring'}
          text={translate('plus.page.restore')}
          onPress={purchase.restore}
          innerStyles={[styles.plusSecondaryButton, styles.bgTransparent]}
          style={styles.mt1}
        />
      )}
      {!!isStoreMissing && (
        <PlusNoticeText
          notice={{text: 'plus.page.unavailable', isError: true}}
        />
      )}
      {!!storeName && (
        <Text style={[styles.mutedTextLabel, styles.plusFooterTerms]}>
          {isElsewhere
            ? `${translate('plus.member.otherStore', {store: storeName})} `
            : ''}
          {translate('plus.member.deleteNote', {store: storeName})}
        </Text>
      )}
    </PlusPageLayout>
  );
}

PlusMember.displayName = 'PlusMember';

export default PlusMember;
