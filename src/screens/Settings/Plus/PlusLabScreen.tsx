import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import usePlusLab from '@hooks/usePlusLab';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import {
  PLUS_ADS,
  PLUS_FEATURES,
  PLUS_NUDGE_LEVELS,
  PLUS_NUDGES,
} from '@libs/Plus/plan';
import type {
  PlusAdId,
  PlusFeature,
  PlusNudgeLevel,
  PlusSurface,
} from '@libs/Plus/plan';
import getPlusNow from '@libs/Plus/time';
import {PlusLab} from '@userActions/Plus';
import ROUTES from '@src/ROUTES';
import type {PlusLabIdentity, PlusLabOutcome} from '@src/types/onyx/PlusLab';
import {formatPlusDate} from './plusTexts';

/**
 * Texts in English only and not in `src/languages`: nobody but a tester sees
 * this screen, and a production build doesn't have it.
 */
const IDENTITIES: Record<PlusLabIdentity, string> = {
  free: 'Free',
  plus: 'Plus',
  grace_period: 'Payment failed',
  expired: 'Ended',
};
const OUTCOMES: Record<PlusLabOutcome, string> = {
  success: 'Succeeds',
  processing: 'Paid, but late',
  cancelled: 'Cancelled',
  pending: 'Waits for approval',
  already_owned: 'Owned already',
  other_account: 'Owned by another account',
  unavailable: 'No connection',
  error: 'Fails',
};
const PRICES = ['79 Kč', '1 299,00 CZK', '$3.99'];
const TRIAL_DAYS = [0, 7, 14];
const DAY_OFFSETS = [1, 3, 7, 14, 30];
const SURFACES: Record<PlusSurface, string> = {
  HOME_CARD: 'Card on Home',
  FEED_CARD: 'Card in the feed',
  FULL_SCREEN: 'Full screen',
};

const FEATURES = (Object.keys(PLUS_FEATURES) as PlusFeature[]).filter(
  feature => PLUS_FEATURES[feature].isBuilt,
);
const LEVELS = Object.keys(PLUS_NUDGE_LEVELS) as PlusNudgeLevel[];
const ADS = Object.keys(PLUS_ADS) as PlusAdId[];

function LabSection({title, children}: {title: string; children: ReactNode}) {
  const styles = useThemeStyles();
  return (
    <View style={[styles.mt5, styles.ph5]}>
      <Text style={[styles.textStrong, styles.mb2]}>{title}</Text>
      <View style={[styles.flexRow, styles.flexWrap, styles.gap2]}>
        {children}
      </View>
    </View>
  );
}

LabSection.displayName = 'LabSection';

type LabOption<T> = {value: T; label: string};

type LabChoiceProps<T> = {
  title: string;
  options: Array<LabOption<T>>;
  selected: T;
  onSelect: (value: T) => void;
};

/** One thing to pretend, with its choices as buttons. The yellow one is on. */
function LabChoice<T extends string | number | boolean | null>({
  title,
  options,
  selected,
  onSelect,
}: LabChoiceProps<T>) {
  return (
    <LabSection title={title}>
      {options.map(({value, label}) => (
        <Button
          key={String(value)}
          medium
          success={value === selected}
          text={label}
          accessibilityLabel={`${title}: ${label}`}
          onPress={() => onSelect(value)}
        />
      ))}
    </LabSection>
  );
}

LabChoice.displayName = 'LabChoice';

function toOptions<T extends string>(
  labels: Record<T, string>,
): Array<LabOption<T | null>> {
  return (Object.keys(labels) as T[]).map(value => ({
    value,
    label: labels[value],
  }));
}

const REALLY: LabOption<null> = {value: null, label: 'As it really is'};

/**
 * The Plus lab (docs/premium.md, 9.3): what a tester can pretend about Kiroku
 * Plus, on this phone only. Reached from the last row of Settings, in builds
 * that aren't production.
 */
function PlusLabScreen() {
  const styles = useThemeStyles();
  const {preferredLocale} = useLocalize();
  const lab = usePlusLab();
  const {isPlanOn, hasPlus, state, plan} = usePlus();
  const store = lab?.store;
  const today = formatPlusDate(
    getPlusNow(lab?.dayOffset),
    getPlusNow(),
    DateUtils.getDateFnsLocale(preferredLocale),
  );

  return (
    <ScreenWrapper testID={PlusLabScreen.displayName}>
      <HeaderWithBackButton
        title="Plus lab"
        onBackButtonPress={() => Navigation.goBack(ROUTES.SETTINGS)}
      />
      <ScrollView contentContainerStyle={styles.pb5}>
        <Text style={[styles.mutedTextLabel, styles.ph5, styles.pt3]}>
          {[
            'Only this phone pretends. Nothing is bought and nothing is sent.',
            `Now: plan ${isPlanOn ? 'on' : 'off'}, ${hasPlus ? 'has' : 'no'} Plus (${state.status}), ${today}.`,
          ].join('\n')}
        </Text>
        <LabSection title="Look">
          <Button
            medium
            text="Open the plan's page"
            onPress={() =>
              Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('lab'))
            }
          />
          <Button
            medium
            text="Everything as it really is"
            onPress={PlusLab.reset}
          />
        </LabSection>
        <LabChoice
          title="The plan"
          options={[
            {value: null, label: 'As the flag says'},
            {value: 'on', label: 'On'},
            {value: 'off', label: 'Off'},
          ]}
          selected={lab?.plan ?? null}
          onSelect={value => PlusLab.setPlan(value)}
        />
        <LabChoice
          title="Who I am"
          options={[REALLY, ...toOptions(IDENTITIES)]}
          selected={lab?.identity ?? null}
          onSelect={PlusLab.setIdentity}
        />
        <LabChoice
          title="The balance"
          options={[
            {value: null, label: 'As the flag says'},
            {value: 'A', label: 'A'},
            {value: 'B', label: 'B'},
          ]}
          selected={lab?.balance ?? null}
          onSelect={value => PlusLab.setBalance(value)}
        />
        <LabChoice
          title="The pretend store"
          options={[
            {value: false, label: 'Off'},
            {value: true, label: 'On'},
          ]}
          selected={store?.isOn === true}
          onSelect={isOn => PlusLab.setStore({isOn})}
        />
        {!!store?.isOn && (
          <>
            <LabChoice
              title="Its price"
              options={PRICES.map(price => ({value: price, label: price}))}
              selected={store.price ?? ''}
              onSelect={price => PlusLab.setStore({price})}
            />
            <LabChoice
              title="Free days at the start"
              options={TRIAL_DAYS.map(days => ({
                value: days,
                label: days === 0 ? 'None' : String(days),
              }))}
              selected={store.trialDays ?? 0}
              onSelect={trialDays => PlusLab.setStore({trialDays})}
            />
            <LabChoice
              title="How a purchase ends"
              options={toOptions(OUTCOMES)}
              selected={store.outcome ?? 'success'}
              onSelect={outcome =>
                PlusLab.setStore({outcome: outcome ?? 'success'})
              }
            />
          </>
        )}
        <LabChoice
          title="The day"
          options={[
            {value: 0, label: 'Today'},
            ...DAY_OFFSETS.map(days => ({value: days, label: `+${days}`})),
          ]}
          selected={lab?.dayOffset ?? 0}
          onSelect={days => PlusLab.setDayOffset(days || null)}
        />
        <LabChoice
          title="How loud the ads are"
          options={[
            {value: null, label: 'As the plan says'},
            ...LEVELS.map(level => ({value: level, label: level})),
          ]}
          selected={lab?.level ?? null}
          onSelect={PlusLab.setLevel}
        />
        {(Object.keys(PLUS_NUDGES.surfaces) as PlusSurface[]).map(surface => (
          <LabChoice
            key={surface}
            title={`Show on Home now: ${SURFACES[surface]}`}
            options={ADS.map(ad => ({value: ad, label: ad}))}
            selected={lab?.nudge?.surface === surface ? lab.nudge.ad : null}
            onSelect={ad => {
              if (ad) {
                PlusLab.showNudge(surface, ad);
              }
            }}
          />
        ))}
        <LabSection title="What was shown">
          <Button
            medium
            text="Forget all of it"
            onPress={PlusLab.resetNudges}
          />
        </LabSection>
        {FEATURES.map(feature => (
          <LabChoice
            key={feature}
            title={`${feature}, now ${plan.features[feature].treatment}`}
            options={[
              {value: null, label: 'As the plan says'},
              ...PLUS_FEATURES[feature].allowed.map(treatment => ({
                value: treatment,
                label: treatment,
              })),
            ]}
            selected={lab?.treatments?.[feature] ?? null}
            onSelect={treatment => PlusLab.setTreatment(feature, treatment)}
          />
        ))}
      </ScrollView>
    </ScreenWrapper>
  );
}

PlusLabScreen.displayName = 'PlusLabScreen';

export default PlusLabScreen;
