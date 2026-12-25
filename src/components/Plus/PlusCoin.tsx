import React, {useCallback, useSyncExternalStore} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import useThemeStyles from '@hooks/useThemeStyles';
import * as FeatureFlags from '@libs/FeatureFlags';
import Navigation from '@libs/Navigation/Navigation';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {UserDataList} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type PlusCoinProps = {
  /** How wide and high it is. */
  size: number;
};

/**
 * The coin of Kiroku Plus, as a picture. A full-color "object" on purpose, so
 * it takes no tint. Next to a name use `PlusCoinForUser`.
 */
function PlusCoin({size}: PlusCoinProps) {
  return <Icon src={KirokuIcons.SupporterCoin} width={size} height={size} />;
}

PlusCoin.displayName = 'PlusCoin';

type PlusCoinForUserProps = PlusCoinProps & {
  /** Whose name it stands next to. */
  userID: UserID | undefined;

  /** Whether a tap opens the plan's page. */
  isPressable?: boolean;
};

function NameCoin({
  size,
  isPressable = false,
}: Omit<PlusCoinForUserProps, 'userID'>) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const label = translate('plus.coinAccessibilityLabel');

  if (!isPressable) {
    return (
      <View accessibilityLabel={label} accessibilityRole="image" accessible>
        <PlusCoin size={size} />
      </View>
    );
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={label}
      role="button"
      onPress={() => Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('coin'))}
      style={styles.plusCoinButton}>
      <PlusCoin size={size} />
    </PressableWithFeedback>
  );
}

NameCoin.displayName = 'NameCoin';

function OwnCoin(props: Omit<PlusCoinForUserProps, 'userID'>) {
  const {hasPlus} = usePlus();
  // eslint-disable-next-line react/jsx-props-no-spreading
  return hasPlus ? <NameCoin {...props} /> : null;
}

OwnCoin.displayName = 'OwnCoin';

function OthersCoin({userID, ...props}: PlusCoinForUserProps) {
  // The flag the supporter badge reads. It stands for Plus now, so older apps
  // show a badge to the same people.
  const hasPlusSelector = useCallback(
    (list: OnyxEntry<UserDataList>) =>
      !!userID && list?.[userID]?.is_supporter === true,
    [userID],
  );
  const [hasPlus] = useOnyx(ONYXKEYS.USER_DATA_LIST, {
    canBeMissing: true,
    selector: hasPlusSelector,
  });
  // eslint-disable-next-line react/jsx-props-no-spreading
  return hasPlus ? <NameCoin {...props} /> : null;
}

OthersCoin.displayName = 'OthersCoin';

/**
 * The coin next to the name of somebody who has Kiroku Plus. Nothing for the
 * others, and nothing at all while the plan is off.
 */
function PlusCoinForUser({userID, ...props}: PlusCoinForUserProps) {
  const isPlanOn = useIsPlusPlanOn();
  const accountID = useSyncExternalStore(
    FeatureFlags.subscribe,
    FeatureFlags.getAccountID,
  );

  if (!isPlanOn || !userID) {
    return null;
  }
  return userID === accountID ? (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <OwnCoin {...props} />
  ) : (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <OthersCoin userID={userID} {...props} />
  );
}

PlusCoinForUser.displayName = 'PlusCoinForUser';

export default PlusCoin;
export {PlusCoinForUser};
export type {PlusCoinForUserProps, PlusCoinProps};
