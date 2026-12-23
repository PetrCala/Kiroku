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

const USUAL_LABEL_PATHS: Record<GroupUsualDrink, TranslationPaths> = {
  beer: 'groups.month.usualA11y.beer',
  wine: 'groups.month.usualA11y.wine',
  cocktail: 'groups.month.usualA11y.cocktail',
  shot: 'groups.month.usualA11y.shot',
};

type GroupMonthPersonProps = {
  /** Who it is, and what the month says about them */
  row: GroupMonthRow;
};

/**
 * One person in the comparison (docs/groups.md, 6.2 and 9.3): their name, under
 * it their alcohol-free days, and on the right what they usually drink. It opens
 * their profile.
 *
 * The days are small text under each name and never a column, which the eye
 * would sort people by. They look the same whatever they say. Somebody with
 * nothing logged has no number, so that not logging doesn't read as the best
 * month here.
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
  const count =
    freeDays !== undefined && days > 0
      ? translate('groups.month.count', {freeDays, days})
      : undefined;
  // Nobody who has logged nothing has a usual, also when the server sends one.
  const shownUsual = hasNothingLogged ? undefined : usual;
  // Under nobody else's row, and worded the same whichever way it went.
  const hasOwnBefore = !!count && freeDaysBefore !== undefined;
  const spokenDetails = [
    hasNothingLogged ? translate('groups.month.nothingLogged') : count,
    shownUsual ? translate(USUAL_LABEL_PATHS[shownUsual]) : undefined,
    hasOwnBefore
      ? translate('groups.month.ownBeforeA11y', {count: freeDaysBefore})
      : undefined,
  ].filter(Boolean);
  const spoken =
    spokenDetails.length > 0
      ? `${displayName}: ${spokenDetails.join(', ')}`
      : displayName;

  return (
    <PressableWithFeedback
      accessibilityLabel={spoken}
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
          {count ? (
            // Two lines on a narrow phone, never cut.
            <Text
              style={styles.mutedTextLabel}
              testID={`group-month-count-${userID}`}>
              {count}
            </Text>
          ) : null}
        </View>
        {!!shownUsual && (
          <View style={styles.groupMonthUsual}>
            <Icon
              src={USUAL_ICONS[shownUsual]}
              width={variables.groupUsualIconSize}
              height={variables.groupUsualIconSize}
              fill={theme.icon}
            />
            <Text
              style={styles.mutedTextLabel}
              testID={`group-month-usual-${userID}`}>
              {translate(USUAL_TEXT_PATHS[shownUsual])}
            </Text>
          </View>
        )}
      </View>
      {hasOwnBefore ? (
        <Text
          style={[styles.mutedTextLabel, styles.groupMonthOwnBefore]}
          testID="group-month-own-before">
          {translate('groups.month.ownBefore', {count: freeDaysBefore})}
        </Text>
      ) : null}
    </PressableWithFeedback>
  );
}

GroupMonthPerson.displayName = 'GroupMonthPerson';

export default GroupMonthPerson;
export {USUAL_ICONS};
