import React, {useState} from 'react';
import {View} from 'react-native';
import GroupChoiceRow from '@components/Groups/GroupChoiceRow';
import GroupMonthProblem from '@components/Groups/GroupMonthProblem';
import type {LoadedGroupState} from '@components/Groups/GroupScreenLayout';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getGroupSharing} from '@libs/GroupStatistics/levels';
import type {GroupSharing} from '@libs/GroupStatistics/levels';
import {getGroupErrorKind, setGroupCompare} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import CONST from '@src/CONST';
import type {GroupID} from '@src/types/onyx';
import SHARING_TEXTS from './sharingTexts';

const CHOICES = [
  'amounts',
  'days',
  'nothing',
] as const satisfies readonly GroupSharing[];
const CHOICES_WITH_MONTH = [...CHOICES, 'month'] as const;

type SharingChoicesProps = {
  groupID: GroupID;
  state: LoadedGroupState;
};

/**
 * What the user shares in a group, one of three (docs/group-statistics.md, 6.2).
 * A tap changes it without asking again, because each choice says what it shows.
 *
 * Whoever has only the month comparison, from before there were statistics, has
 * that as a fourth one. It's gone once they leave it.
 */
function SharingChoices({groupID, state}: SharingChoicesProps) {
  const {group, isOffline} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isHiddenFromAll =
    useCurrentUserDataVisibility()?.hide_from_all === true;
  // One that's on its way is marked already, as a switch shows its other side.
  const [chosen, setChosen] = useState<GroupSharing>();
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();
  const sharing = getGroupSharing(group);
  const marked = chosen ?? sharing;

  const choose = (next: GroupSharing) => {
    // There's no way back to the month alone.
    if (next === sharing || next === 'month') {
      return;
    }
    setErrorKind(undefined);
    setChosen(next);
    setGroupCompare(groupID, next === 'nothing' ? false : next)
      .catch((error: unknown) => setErrorKind(getGroupErrorKind(error)))
      .finally(() => setChosen(undefined));
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.pt3, styles.pb5]}
      testID="group-sharing">
      <Text style={[styles.textNormal, styles.ph5, styles.pb4]}>
        {translate('groups.sharing.text')}
      </Text>
      {!!isHiddenFromAll && (
        <View style={styles.pb2}>
          <GroupMonthProblem content="hidden" onRetry={() => {}} />
        </View>
      )}
      <View
        accessibilityRole={CONST.ROLE.RADIOGROUP}
        accessibilityLabel={translate('groups.sharing.title')}
        style={styles.groupSettingsCard}>
        {(sharing === 'month' ? CHOICES_WITH_MONTH : CHOICES).map(choice => (
          <GroupChoiceRow
            key={choice}
            title={translate(SHARING_TEXTS[choice].title)}
            detail={translate(SHARING_TEXTS[choice].detail)}
            isDetailWhole
            isPicked={marked === choice}
            isDisabled={!!chosen}
            // While the user hides from everybody there's nothing to share.
            isUnavailable={
              isOffline || (isHiddenFromAll && choice !== 'nothing')
            }
            onPick={() => choose(choice)}
            testID={`group-sharing-${choice}`}
          />
        ))}
      </View>
      {!!errorKind && (
        <Text
          accessibilityRole="alert"
          style={[styles.textLabel, styles.textDanger, styles.ph5]}
          testID="group-sharing-error">
          {translate(
            getGroupErrorTextPath(errorKind, 'groups.sharing.couldNotChange'),
          )}
        </Text>
      )}
    </ScrollView>
  );
}

SharingChoices.displayName = 'SharingChoices';

export default SharingChoices;
