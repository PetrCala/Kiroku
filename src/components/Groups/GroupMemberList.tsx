import React, {useState} from 'react';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useSteadyPress from '@hooks/useSteadyPress';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getInvitedToGroup, getSortedGroupMembers} from '@libs/GroupUtils';
import {getGroupErrorKind} from '@userActions/Group';
import {
  removeGroupMember,
  setGroupAdmin,
  withdrawGroupInvite,
} from '@userActions/GroupMembership';
import type {TranslationPaths} from '@src/languages/types';
import type {Group, GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import GroupInvitedRow from './GroupInvitedRow';
import GroupMemberActions from './GroupMemberActions';
import GroupMemberRow from './GroupMemberRow';

type GroupMemberListProps = {
  groupID: GroupID;
  group: Group;

  /** The signed-in user */
  myID: UserID | undefined;
};

/**
 * Who's in a group, and below them who's invited (docs/groups.md, 4.6). A change
 * to somebody waits for the server: until then they're dimmed, and what went
 * wrong is said under them.
 */
function GroupMemberList({groupID, group, myID}: GroupMemberListProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const [managed, setManaged] = useState<{userID: UserID; name: string}>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [busyIDs, setBusyIDs] = useState<UserID[]>([]);
  const [problem, setProblem] = useState<{userID: UserID; text: string}>();

  const members = getSortedGroupMembers(group, myID);
  const invited = getInvitedToGroup(group, myID);
  // An error is a line under its row, so it moves the rows below it too.
  const takeBackIfSteady = useSteadyPress(
    [...members, ...invited]
      .map(({userID}) => userID)
      .concat(problem ? `${problem.userID}+error` : [])
      .join(),
  );

  const change = (
    userID: UserID,
    request: Promise<void>,
    failedText: TranslationPaths,
  ) => {
    setProblem(undefined);
    setBusyIDs(current => [...current, userID]);
    request
      .catch((error: unknown) =>
        setProblem({
          userID,
          text: translate(
            getGroupErrorTextPath(getGroupErrorKind(error), failedText),
          ),
        }),
      )
      .finally(() =>
        setBusyIDs(current => current.filter(id => id !== userID)),
      );
  };

  const openMenu = (userID: UserID, name: string) => {
    setManaged({userID, name});
    setIsMenuVisible(true);
  };

  const getErrorText = (userID: UserID) =>
    problem?.userID === userID ? problem.text : undefined;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.pb5}
        testID="group-members-list">
        <Section
          title={translate('groups.peopleCount', {count: members.length})}
          titleStyles={styles.sectionTitleSimple}
          childrenStyles={styles.pt2}>
          {members.map(entry => (
            <GroupMemberRow
              key={entry.userID}
              entry={entry}
              isFriend={!!userData?.friends?.[entry.userID]}
              isBusy={busyIDs.includes(entry.userID)}
              errorText={getErrorText(entry.userID)}
              onOpenMenu={openMenu}
            />
          ))}
        </Section>
        {invited.length > 0 && (
          <Section
            title={translate('groups.members.invited', {count: invited.length})}
            titleStyles={styles.sectionTitleSimple}
            childrenStyles={styles.pt2}>
            {invited.map(entry => (
              <GroupInvitedRow
                key={entry.userID}
                entry={entry}
                isInvitedByMe={entry.invitedBy === myID}
                inviterName={
                  group.member_profiles?.[entry.invitedBy]?.display_name
                }
                isBusy={busyIDs.includes(entry.userID)}
                errorText={getErrorText(entry.userID)}
                onTakeBack={userID =>
                  takeBackIfSteady(() =>
                    change(
                      userID,
                      withdrawGroupInvite(groupID, userID),
                      'groups.members.couldNotTakeBack',
                    ),
                  )
                }
              />
            ))}
          </Section>
        )}
      </ScrollView>
      {!!managed && (
        <GroupMemberActions
          group={group}
          myID={myID}
          userID={managed.userID}
          name={managed.name}
          isMenuVisible={isMenuVisible}
          onMenuClose={() => setIsMenuVisible(false)}
          onSetAdmin={(userID, isAdmin) =>
            change(
              userID,
              setGroupAdmin(groupID, userID, isAdmin),
              'groups.members.couldNotChangeRole',
            )
          }
          onRemove={userID =>
            change(
              userID,
              removeGroupMember(groupID, userID),
              'groups.members.couldNotRemove',
            )
          }
        />
      )}
    </>
  );
}

GroupMemberList.displayName = 'GroupMemberList';

export default GroupMemberList;
