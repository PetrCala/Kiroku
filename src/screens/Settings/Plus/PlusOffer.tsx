import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import usePlus from '@hooks/usePlus';
import usePlusLab from '@hooks/usePlusLab';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import {getOwnStore} from '@libs/Plus/ownStore';
import getPlusNow from '@libs/Plus/time';
import ROUTES from '@src/ROUTES';
import PlusNoticeText from './PlusNoticeText';
import PlusPageLayout from './PlusPageLayout';
import PlusPerks from './PlusPerks';
import {
  formatPlusDate,
  formatTrial,
  getStoreName,
  getTrialEnd,
} from './plusTexts';
import type {PlusPurchase} from './usePlusPurchase';

type PlusOfferProps = {purchase: PlusPurchase};

/** The price, the button and what the store will do, or why there's none. */
function OfferFooter({purchase}: PlusOfferProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const {state} = usePlus();
  const {isOffline} = useNetwork();
  const lab = usePlusLab();
  const {isSoldHere, offering, activity, notice, isPending, isOwned} = purchase;

  if (!isSoldHere) {
    return (
      <Text style={[styles.textSupporting, styles.textAlignCenter]}>
        {translate('plus.page.web')}
      </Text>
    );
  }
  if (isPending) {
    return <PlusNoticeText notice={notice} />;
  }
  // Without a connection nobody says who they are, and nothing can be bought.
  const isOutOfReach = offering === null || (!state.isKnown && isOffline);
  // Until it's known who they are, nothing is sold: they may have it already.
  if (!isOutOfReach && (offering === undefined || !state.isKnown)) {
    return (
      <>
        <PlusNoticeText notice={notice} />
        <Text
          accessibilityLiveRegion="polite"
          style={[
            styles.textSupporting,
            styles.plusFooterText,
            styles.plusFooterWait,
          ]}>
          {translate('plus.page.loading')}
        </Text>
        <Button success large isLoading text={translate('plus.page.getPlus')} />
      </>
    );
  }
  if (isOutOfReach || !offering) {
    return (
      <>
        <PlusNoticeText
          notice={notice?.text === 'plus.page.unavailable' ? undefined : notice}
        />
        <Text style={[styles.textSupporting, styles.plusFooterText]}>
          {translate('plus.page.unavailable')}
        </Text>
        <Button
          large
          isLoading={offering === undefined}
          text={translate('supporter.paywallScreen.retry')}
          onPress={purchase.reload}
        />
      </>
    );
  }

  if (isOwned) {
    // Nothing is sold here, so no price and no terms either.
    return (
      <>
        <PlusNoticeText notice={notice} />
        <Button
          success
          large
          isLoading={activity === 'restoring'}
          text={translate('plus.page.restore')}
          onPress={purchase.restore}
        />
      </>
    );
  }

  const {price, freeTrial} = offering;
  const store = getStoreName(getOwnStore() ?? 'APP_STORE', translate);
  const now = getPlusNow(lab?.dayOffset);
  const length = freeTrial && formatTrial(freeTrial, translate);

  return (
    <>
      <View accessible style={styles.plusPriceRow}>
        <Text style={styles.plusPrice} testID="plus-price">
          {price}
        </Text>
        <Text style={styles.textSupporting}>
          {translate('plus.page.perMonth')}
        </Text>
      </View>
      <PlusNoticeText notice={notice} />
      <Button
        success
        large
        isLoading={activity === 'buying'}
        isDisabled={activity === 'restoring'}
        text={
          length
            ? translate('plus.page.startTrial', {length})
            : translate('plus.page.getPlus')
        }
        onPress={purchase.buy}
        testID="plus-buy"
      />
      <Text style={[styles.mutedTextLabel, styles.plusFooterTerms]}>
        {freeTrial && length
          ? translate('plus.page.renewalAfterTrial', {
              length,
              price,
              date: formatPlusDate(
                getTrialEnd(freeTrial, now),
                now,
                DateUtils.getDateFnsLocale(preferredLocale),
              ),
              store,
            })
          : translate('plus.page.renewal', {store})}
      </Text>
    </>
  );
}

OfferFooter.displayName = 'OfferFooter';

/**
 * The page of Kiroku Plus for somebody who doesn't have it (docs/premium.md,
 * 9.1). While the plan is off it's only for people who had it once, and sells
 * nothing.
 */
function PlusOffer({purchase}: PlusOfferProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const {isPlanOn, state} = usePlus();
  const lab = usePlusLab();
  const hasSharedSessions = useSharedSessionsEnabled();
  const hasCrews = useGroupsEnabled();

  const ended =
    state.status === 'expired' && state.endsAt !== undefined
      ? translate('plus.member.ended', {
          date: formatPlusDate(
            state.endsAt,
            getPlusNow(lab?.dayOffset),
            DateUtils.getDateFnsLocale(preferredLocale),
          ),
        })
      : undefined;
  const canRestore = purchase.isSoldHere && !purchase.isOwned;
  const links = [
    ...(canRestore
      ? [{label: translate('plus.page.restore'), onPress: purchase.restore}]
      : []),
    {
      label: translate('common.subscriptionTerms'),
      onPress: () => Navigation.navigate(ROUTES.SETTINGS_SUBSCRIPTION_TERMS),
    },
    {
      label: translate('common.termsOfService'),
      onPress: () => Navigation.navigate(ROUTES.SETTINGS_TERMS_OF_SERVICE),
    },
    {
      label: translate('common.privacyPolicy'),
      onPress: () => Navigation.navigate(ROUTES.SETTINGS_PRIVACY_POLICY),
    },
  ];

  return (
    <PlusPageLayout
      isOffer
      title={translate(isPlanOn ? 'plus.page.title' : 'plus.name')}
      footer={isPlanOn ? <OfferFooter purchase={purchase} /> : undefined}
      testID="PlusScreen">
      <Text style={styles.plusSubtitle}>
        {ended ?? (isPlanOn ? translate('plus.page.subtitle') : '')}
      </Text>
      {isPlanOn ? (
        <>
          <PlusPerks />
          <View accessible style={styles.plusFreeCard}>
            <Text style={styles.textStrong}>
              {translate('plus.page.freeTitle')}
            </Text>
            <Text style={styles.mutedTextLabel}>
              {translate('plus.page.freeText', {hasSharedSessions, hasCrews})}
            </Text>
          </View>
        </>
      ) : (
        <PlusNoticeText notice={purchase.notice} />
      )}
      <View style={styles.plusLinks}>
        {links.map(({label, onPress}) => (
          <PressableWithFeedback
            key={label}
            accessibilityLabel={label}
            role="link"
            disabled={purchase.activity !== 'none'}
            onPress={onPress}
            style={styles.plusLink}>
            <Text style={styles.mutedTextLabel}>{label}</Text>
          </PressableWithFeedback>
        ))}
      </View>
    </PlusPageLayout>
  );
}

PlusOffer.displayName = 'PlusOffer';

export default PlusOffer;
