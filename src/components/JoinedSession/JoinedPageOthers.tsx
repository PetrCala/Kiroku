import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {JoinedOther} from './getJoinedPageParts';
import JoinedFriendRow from './JoinedFriendRow';
import JoinedStateLabel from './JoinedStateLabel';

type JoinedPageOthersProps = {
  /** At least one of them */
  people: JoinedOther[];

  /** Whether somebody is still out, so that it matters who is */
  isRunning: boolean;

  /**
   * From when what's known of them is, once that has to be said. `null` if nobody
   * knows.
   */
  statedAsOf: Timestamp | null | undefined;

  /** Whether the user can ask those who aren't friends to be */
  canAddFriends?: boolean;
};

/**
 * Who else was there and whose session the user can't see: a face, a name and
 * where they stand, under everybody's rows.
 */
function JoinedPageOthers({
  people,
  isRunning,
  statedAsOf,
  canAddFriends = false,
}: JoinedPageOthersProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View style={styles.joinedPageOthers} testID="joined-page-others">
      <Text style={[styles.microCapsLabel, styles.joinedPageOthersTitle]}>
        {translate('joinedSessionPage.alsoThere')}
      </Text>
      {people.map(({userID, profile, standing}) => {
        const name = profile.display_name || translate('common.unknown');
        const person = (
          <View accessible style={styles.joinedPageOtherPerson}>
            <ProfileImage
              photoUrl={profile.photo_url}
              style={styles.avatarSmallNormal}
            />
            <View style={styles.joinedPageOtherWords}>
              <Text
                style={[
                  styles.textNormal,
                  styles.textStrong,
                  styles.flexShrink1,
                ]}
                numberOfLines={1}>
                {name}
              </Text>
              {!!isRunning && !!standing && (
                <JoinedStateLabel
                  isLive={standing.isLive}
                  endedAt={standing.endedAt}
                  statedAsOf={statedAsOf}
                />
              )}
            </View>
          </View>
        );
        const testID = `joined-page-other-${userID}`;
        return canAddFriends ? (
          <JoinedFriendRow
            key={userID}
            userID={userID}
            name={name}
            style={styles.joinedPageOther}
            errorRowStyles={[styles.ph3, styles.pb2]}
            testID={testID}>
            {person}
          </JoinedFriendRow>
        ) : (
          <View key={userID} style={styles.joinedPageOther} testID={testID}>
            {person}
          </View>
        );
      })}
    </View>
  );
}

JoinedPageOthers.displayName = 'JoinedPageOthers';

export default JoinedPageOthers;
