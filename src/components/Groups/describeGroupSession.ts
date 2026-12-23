import type {LocaleContextProps} from '@components/LocaleContextProvider';
import DateUtils from '@libs/DateUtils';
import {summarizePeople} from '@libs/GroupUtils';
import type {GroupSessionEntry} from '@libs/GroupUtils';
import {getDefaultSessionName} from '@libs/SessionName';
import type {Group} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {UserID, UserList} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

type GroupSessionDescription = {
  /** The name the host typed, or the one the session goes by until it has one */
  sessionName: string;

  /** Whose it is. `undefined` when the server sent no name for them */
  host: string | undefined;

  /**
   * Since when, and who's in it: "since 18:47 · Kuba, Terka and 2 more". The
   * time comes first, so that long names can't push it out.
   */
  detail: string;
};

type DescribeGroupSessionParams = {
  session: GroupSessionEntry;
  group: Group;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Their friends right now */
  friends: UserList | undefined;

  /** The reader's time zone, which the time is in */
  timezone: SelectedTimezone | undefined;

  locale: Locale | undefined;
  translate: LocaleContextProps['translate'];
};

/**
 * What the group's page says about a session that's on (docs/groups.md, 4.3).
 * Whose it is everybody may know. Of the rest only the reader's friends are
 * named, whatever the server sent, and the others are a number (5.1).
 */
function describeGroupSession({
  session,
  group,
  userID,
  friends,
  timezone,
  locale,
  translate,
}: DescribeGroupSessionParams): GroupSessionDescription {
  const hostID = session.host_id;
  const isMine = hostID === userID;
  const getName = (personID: UserID) =>
    personID === userID
      ? translate('groups.you')
      : group.member_profiles?.[personID]?.display_name;

  const inIt = new Set([hostID, ...(session.member_ids ?? [])]);
  if (userID && session.is_member) {
    inIt.add(userID);
  }
  const named = [...inIt]
    .filter(
      personID =>
        personID === userID || personID === hostID || !!friends?.[personID],
    )
    .sort(
      (a, b) =>
        Number(b === userID) - Number(a === userID) ||
        Number(b === hostID) - Number(a === hostID),
    );
  const {names, otherCount} = summarizePeople(
    named,
    getName,
    (session.other_count ?? 0) + inIt.size - named.length,
  );
  const people =
    names.length > 0
      ? translate('groups.session.people', {names, otherCount})
      : translate('groups.peopleCount', {count: otherCount});
  const since = translate('groups.session.since', {
    time: DateUtils.getLocalizedTime(session.start_time, timezone),
  });

  const hostName = getName(hostID)?.trim();
  const getHost = () => {
    if (isMine) {
      return translate('groups.session.yours');
    }
    return hostName
      ? translate('groups.session.host', {displayName: hostName})
      : undefined;
  };

  const typedName = session.name?.trim() ?? '';
  const defaultName = getDefaultSessionName(
    {
      start_time: session.start_time,
      timezone: session.timezone,
      ongoing: true,
    },
    locale,
  );

  return {
    sessionName: typedName === '' ? defaultName : typedName,
    host: getHost(),
    detail: `${since} · ${people}`,
  };
}

export default describeGroupSession;
export type {GroupSessionDescription};
