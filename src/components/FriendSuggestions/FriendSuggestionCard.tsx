import React, {useCallback} from 'react';
import {View} from 'react-native';
import type {OnyxEntry} from 'react-native-onyx';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SuggestedPerson} from '@libs/FriendSuggestions';
import {hasRequestFailed} from '@libs/FriendUtils';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FriendsMetadata} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

type FriendSuggestionCardProps = {
  person: SuggestedPerson;

  onOpen: (userID: UserID) => void;

  onAdd: (person: SuggestedPerson) => void;

  /** @param hasFailed - whether a refused request goes with the card */
  onDismiss: (userID: UserID, hasFailed: boolean) => void;
};

/**
 * Somebody the user may know: who, why, and "Add friend". The button and the X
 * lie beside what opens the profile, not in it: a button in a button is invalid
 * on web, and a screen reader couldn't reach it.
 *
 * A refused request is told in the card, in place of the reason, and the button
 * is back to try again. The usual red line with its own X would make a card this
 * narrow twice as tall, and with it the whole row.
 */
function FriendSuggestionCard({
  person,
  onOpen,
  onAdd,
  onDismiss,
}: FriendSuggestionCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {userID, name, photoUrl, friendCount, friendNames, isAsked} = person;
  const selector = useCallback(
    (data: OnyxEntry<FriendsMetadata>) => data?.[userID],
    [userID],
  );
  const [metadata] = useOnyx(ONYXKEYS.FRIENDS_METADATA, {selector});
  const hasFailed = isAsked && hasRequestFailed(metadata);
  const reason = translate('friendSuggestions.friendsInCommon', {
    count: friendCount,
  });
  const failure = translate('friendSuggestions.requestFailed');

  return (
    <OfflineWithFeedback
      pendingAction={
        isEmptyObject(metadata?.errors) ? metadata?.pendingAction : undefined
      }
      style={styles.flexGrow1}
      contentContainerStyle={styles.flexGrow1}>
      <View
        style={styles.friendSuggestionsCard}
        testID={`friend-suggestion-${userID}`}>
        <PressableWithFeedback
          accessibilityLabel={
            hasFailed
              ? `${name}, ${failure}`
              : translate('friendSuggestions.person', {
                  displayName: name,
                  reason,
                  friendNames: friendNames.join(', '),
                })
          }
          accessibilityRole={CONST.ROLE.BUTTON}
          style={styles.friendSuggestionsPerson}
          wrapperStyle={styles.flexGrow1}
          onPress={() => onOpen(userID)}
          testID={`friend-suggestion-open-${userID}`}>
          <ProfileImage
            photoUrl={photoUrl}
            style={styles.friendSuggestionsPhoto}
          />
          <Text
            style={[styles.textStrong, styles.textAlignCenter]}
            numberOfLines={1}>
            {name}
          </Text>
          {hasFailed ? (
            <Text style={[styles.textLabelError, styles.textAlignCenter]}>
              {failure}
            </Text>
          ) : (
            <>
              <Text style={[styles.mutedTextLabel, styles.textAlignCenter]}>
                {reason}
              </Text>
              <Text
                style={[styles.textMicroSupporting, styles.textAlignCenter]}
                numberOfLines={1}>
                {friendNames.join(', ')}
              </Text>
            </>
          )}
        </PressableWithFeedback>
        <View style={styles.friendSuggestionsAction}>
          {isAsked && !hasFailed ? (
            <View style={styles.friendSuggestionsSent}>
              <Text style={styles.mutedTextLabel} numberOfLines={1}>
                {translate('friendSuggestions.requestSent')}
              </Text>
            </View>
          ) : (
            <Button
              small
              shouldUseAutoHitSlop
              text={translate('friendSuggestions.addFriend')}
              accessibilityLabel={translate('friendSuggestions.addPerson', {
                displayName: name,
              })}
              onPress={() => onAdd(person)}
              testID={`friend-suggestion-add-${userID}`}
            />
          )}
        </View>
        <PressableWithoutFeedback
          accessibilityLabel={translate('friendSuggestions.dismissPerson', {
            displayName: name,
          })}
          accessibilityRole={CONST.ROLE.BUTTON}
          style={styles.friendSuggestionsDismiss}
          onPress={() => onDismiss(userID, hasFailed)}
          testID={`friend-suggestion-dismiss-${userID}`}>
          <Icon
            src={KirokuIcons.Close}
            width={variables.iconSizeExtraSmall}
            height={variables.iconSizeExtraSmall}
            fill={theme.icon}
          />
        </PressableWithoutFeedback>
      </View>
    </OfflineWithFeedback>
  );
}

FriendSuggestionCard.displayName = 'FriendSuggestionCard';

export default FriendSuggestionCard;
