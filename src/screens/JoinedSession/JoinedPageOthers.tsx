import React from 'react';
import {View} from 'react-native';
import JoinedStateLabel from '@components/JoinedSession/JoinedStateLabel';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {JoinedOther} from './getJoinedPageParts';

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
};

/**
 * Who else was there and whose session the user can't see: a face, a name and
 * where they stand, under the rows of the page.
 */
function JoinedPageOthers({
  people,
  isRunning,
  statedAsOf,
}: JoinedPageOthersProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View style={styles.joinedPageOthers} testID="joined-page-others">
      <Text style={[styles.microCapsLabel, styles.joinedPageOthersTitle]}>
        {translate('joinedSessionPage.alsoThere')}
      </Text>
      {people.map(({userID, profile, standing}) => (
        <View
          key={userID}
          accessible
          style={styles.joinedPageOther}
          testID={`joined-page-other-${userID}`}>
          <ProfileImage
            photoUrl={profile.photo_url}
            style={styles.avatarSmallNormal}
          />
          <Text
            style={[styles.textNormal, styles.textStrong, styles.flexShrink1]}
            numberOfLines={1}>
            {profile.display_name || translate('common.unknown')}
          </Text>
          {!!isRunning && !!standing && (
            <JoinedStateLabel
              isLive={standing.isLive}
              endedAt={standing.endedAt}
              statedAsOf={statedAsOf}
            />
          )}
        </View>
      ))}
    </View>
  );
}

JoinedPageOthers.displayName = 'JoinedPageOthers';

export default JoinedPageOthers;
