import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupMonthRow} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import ROUTES from '@src/ROUTES';
import type {GroupUsualDrink} from '@src/types/onyx';
import type IconAsset from '@src/types/utils/IconAsset';

const USUAL_ICONS: Record<GroupUsualDrink, IconAsset> = {
  beer: KirokuIcons.Beer,
  wine: KirokuIcons.Wine,
  cocktail: KirokuIcons.Cocktail,
  shot: KirokuIcons.StrongShot,
};

const USUAL_TEXT_PATHS: Record<GroupUsualDrink, TranslationPaths> = {
  beer: 'groups.month.usual.beer',
  wine: 'groups.month.usual.wine',
  cocktail: 'groups.month.usual.cocktail',
  shot: 'groups.month.usual.shot',
};

type GroupMonthPersonProps = {
  /** Who it is, and what the month says about them */
  row: GroupMonthRow;
};

/**
 * One person in the comparison (docs/groups.md, 6.2 and 9.3): their name, what
 * they usually drink, and their alcohol-free days. It opens their profile.
 *
 * The number looks the same in every row, whatever it is: no colour, no bar and
 * no place. Somebody with nothing logged has none, so that not logging doesn't
 * read as the best month here.
 */
function GroupMonthPerson({row}: GroupMonthPersonProps) {
  const {
    userID,
    profile,
    isMe,
    freeDays,
    days,
    usual,
    hasNothingLogged,
    freeDaysBefore,
  } = row;
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const profileName = profile?.display_name?.trim() ?? '';
  const otherName =
    profileName === '' ? translate('groups.someone') : profileName;
  const displayName = isMe ? translate('groups.you') : otherName;
  const hasCount = freeDays !== undefined && days > 0;
  const usualText = usual ? translate(USUAL_TEXT_PATHS[usual]) : undefined;
  // Under nobody else's row, and worded the same whichever way it went.
  const ownBefore =
    hasCount && freeDaysBefore !== undefined
      ? translate('groups.month.ownBefore', {count: freeDaysBefore})
      : undefined;
  const spokenParts = [
    hasCount
      ? translate('groups.month.rowA11y', {displayName, freeDays, days})
      : displayName,
    hasNothingLogged ? translate('groups.month.nothingLogged') : usualText,
    ownBefore,
  ];

  return (
    <PressableWithFeedback
      accessibilityLabel={spokenParts.filter(Boolean).join(', ')}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.PROFILE.getRoute(userID))}
      testID={`group-month-row-${userID}`}>
      <View style={styles.groupMonthRow}>
        <ProfileImage
          photoUrl={profile?.photo_url}
          style={styles.groupMonthPhoto}
        />
        <View style={styles.flex1}>
          <Text style={styles.headerText} numberOfLines={1}>
            {displayName}
          </Text>
          {hasNothingLogged ? (
            <Text
              style={styles.mutedTextLabel}
              numberOfLines={1}
              testID={`group-month-nothing-${userID}`}>
              {translate('groups.month.nothingLogged')}
            </Text>
          ) : null}
          {!hasNothingLogged && !!usual && (
            <View style={styles.groupMonthUsual}>
              <Icon
                src={USUAL_ICONS[usual]}
                width={variables.groupUsualIconSize}
                height={variables.groupUsualIconSize}
                fill={theme.icon}
              />
              <Text
                style={[styles.mutedTextLabel, styles.flexShrink1]}
                numberOfLines={1}
                testID={`group-month-usual-${userID}`}>
                {usualText}
              </Text>
            </View>
          )}
        </View>
        {hasCount ? (
          <Text
            style={[styles.textNormal, styles.flexShrink0]}
            testID={`group-month-count-${userID}`}>
            {translate('groups.month.count', {freeDays, days})}
          </Text>
        ) : null}
      </View>
      {!!ownBefore && (
        <Text
          style={[styles.mutedTextLabel, styles.groupMonthOwnBefore]}
          testID="group-month-own-before">
          {ownBefore}
        </Text>
      )}
    </PressableWithFeedback>
  );
}

GroupMonthPerson.displayName = 'GroupMonthPerson';

export default GroupMonthPerson;
export {USUAL_ICONS};
