import React from 'react';
import {View} from 'react-native';
import PlusPerkIcon from '@components/Plus/PlusPerkIcon';
import type {PlusPerkPicture} from '@components/Plus/PlusPerkIcon';
import Text from '@components/Text';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import {getPerks} from '@libs/Plus/access';
import type {PlusFeature} from '@libs/Plus/plan';
import {PLUS_PALETTE_IDS} from '@libs/SessionColorPalettes';

type Perk = {picture: PlusPerkPicture; title: string; text: string};

/**
 * What Kiroku Plus gives right now, from the plan's table: only what is built,
 * what isn't free, and what the app has at all.
 */
function PlusPerks() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {plan, limitOf} = usePlus();
  const hasCrews = useGroupsEnabled();
  const hasSharedSessions = useSharedSessionsEnabled();
  const {OWN_CREWS, SHARED_SESSION_PEOPLE, SESSION_PHOTOS} = plan.features;

  // Without an entry here a feature shows nowhere on the page.
  const perks: Partial<Record<PlusFeature, Perk>> = {
    AD_FREE: {
      picture: 'noAds',
      title: translate('plus.page.perks.adFree.title'),
      text: translate('plus.page.perks.adFree.text'),
    },
    EXTRA_PALETTES: {
      picture: 'palettes',
      title: translate('plus.page.perks.extraPalettes.title', {
        count: PLUS_PALETTE_IDS.length,
      }),
      text: translate('plus.page.perks.extraPalettes.text'),
    },
    CUSTOM_PALETTE: {
      picture: 'ownPalette',
      title: translate('plus.page.perks.customPalette.title'),
      text: translate('plus.page.perks.customPalette.text'),
    },
    PLUS_COIN: {
      picture: 'coin',
      title: translate('plus.page.perks.coin.title'),
      text: translate('plus.page.perks.coin.text'),
    },
    OWN_CREWS: hasCrews
      ? {
          picture: 'crews',
          title: translate('plus.page.perks.crews.title', {
            count: OWN_CREWS.plus,
          }),
          text: translate('plus.page.perks.crews.text'),
        }
      : undefined,
    SHARED_SESSION_PEOPLE: hasSharedSessions
      ? {
          picture: 'people',
          title: translate('plus.page.perks.people.title', {
            count: SHARED_SESSION_PEOPLE.plus,
          }),
          text: translate('plus.page.perks.people.text', {
            count: limitOf('SHARED_SESSION_PEOPLE'),
          }),
        }
      : undefined,
    SESSION_PHOTOS: {
      picture: 'photos',
      title: translate('plus.page.perks.photos.title', {
        count: SESSION_PHOTOS.plus,
      }),
      text: translate('plus.page.perks.photos.text', {
        count: limitOf('SESSION_PHOTOS'),
      }),
    },
  };
  const shown = getPerks(plan).flatMap(feature => {
    const perk = perks[feature];
    return perk ? [{feature, ...perk}] : [];
  });

  if (shown.length === 0) {
    return null;
  }
  return (
    <View style={styles.plusCard} testID="plus-perks">
      {shown.map(({feature, picture, title, text}, index) => (
        <View
          key={feature}
          accessible
          style={[styles.plusPerk, index > 0 && styles.plusHairline]}
          testID={`plus-perk-${feature}`}>
          <PlusPerkIcon picture={picture} />
          <View style={styles.flex1}>
            <Text style={styles.textStrong}>{title}</Text>
            <Text style={styles.mutedTextLabel}>{text}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

PlusPerks.displayName = 'PlusPerks';

export default PlusPerks;
