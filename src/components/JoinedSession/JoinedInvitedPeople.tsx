import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Section from '@components/Section';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import {getInvitedPeople, getJoinedMemberName} from '@libs/JoinedSessionUtils';
import {cancelJoinedInvite} from '@userActions/JoinedSession';
import type {JoinedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import JoinedPersonRow from './JoinedPersonRow';

type JoinedInvitedPeopleProps = {
  /** The link they were asked to join */
  joined: JoinedSession;

  /** As on the live screen's "Together" tab: one more of its cards */
  isCompact?: boolean;
};

/**
 * Who was asked and hasn't answered, whoever asked them. The user can take back
 * the invites they sent themselves. Renders nothing when there are none.
 */
function JoinedInvitedPeople({
  joined,
  isCompact = false,
}: JoinedInvitedPeopleProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const currentUserID = auth.currentUser?.uid;
  const [cancelling, setCancelling] = useState<UserID[]>([]);
  const [hasFailed, setHasFailed] = useState(false);
  const invited = getInvitedPeople(joined);

  if (invited.length === 0) {
    return null;
  }

  const takeBack = (userID: UserID) => {
    setHasFailed(false);
    setCancelling(current => [...current, userID]);
    cancelJoinedInvite(joined.id, userID).then(({kind}) => {
      setCancelling(current => current.filter(id => id !== userID));
      // Gone already: they've answered it, or it ran out.
      setHasFailed(kind !== 'ok' && kind !== 'not_found');
    });
  };

  const title = translate('sharedSessionLive.membersScreen.invited', {
    count: invited.length,
  });
  const people = (
    <>
      {invited.map(({userID, member}) => (
        <JoinedPersonRow
          key={userID}
          userID={userID}
          joined={joined}
          isCompact={isCompact}
          description={translate('sharedSessionLive.membersScreen.notAnswered')}
          action={
            member.invited_by === currentUserID ? (
              <Button
                small
                text={translate('joinedSession.people.takeBack')}
                accessibilityLabel={translate(
                  'joinedSession.people.takeBackLabel',
                  {
                    displayName:
                      getJoinedMemberName(joined, userID) ??
                      translate('common.unknown'),
                  },
                )}
                onPress={() => takeBack(userID)}
                isLoading={cancelling.includes(userID)}
                isDisabled={isOffline}
                testID={`joined-take-back-${userID}`}
              />
            ) : undefined
          }
        />
      ))}
      {hasFailed ? (
        <Text
          style={[
            styles.textLabelSupporting,
            styles.textDanger,
            isCompact ? [styles.ph3, styles.pv1] : styles.mt2,
          ]}
          testID="joined-take-back-error">
          {translate('joinedSession.people.takeBackFailed')}
        </Text>
      ) : null}
    </>
  );

  return isCompact ? (
    <View style={[styles.sessionFeedCard, styles.joinedPageOthers]}>
      <Text style={[styles.microCapsLabel, styles.joinedPageOthersTitle]}>
        {title}
      </Text>
      {people}
    </View>
  ) : (
    <Section
      title={title}
      titleStyles={styles.sectionTitleSimple}
      childrenStyles={styles.pt2}>
      {people}
    </Section>
  );
}

JoinedInvitedPeople.displayName = 'JoinedInvitedPeople';

export default JoinedInvitedPeople;
