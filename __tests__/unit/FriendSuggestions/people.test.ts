import getSuggestedPeople from '@libs/FriendSuggestions';
import CONST from '@src/CONST';
import type {
  FriendSuggestion,
  FriendSuggestions,
  UserData,
  UserDataList,
} from '@src/types/onyx';

const ME = 'me';

const makePerson = (name: string, data: Partial<UserData> = {}) =>
  ({profile: {display_name: name, photo_url: `${name}.webp`}, ...data}) as
    UserData | undefined;

const makeUsers = (me: Partial<UserData> = {}): UserDataList =>
  ({
    [ME]: makePerson('Me', {friends: {ann: true, bob: true}, ...me}),
    ann: makePerson('Ann'),
    bob: makePerson('Bob'),
    cat: makePerson('Cat'),
    dan: makePerson('Dan'),
    eve: makePerson('Eve'),
  }) as UserDataList;

const item = (
  rank: number,
  more: Partial<FriendSuggestion> = {},
): FriendSuggestion => ({
  rank,
  mutual_friend_count: 1,
  mutual_friend_ids: ['ann'],
  ...more,
});

const suggestions = (
  items: Record<string, FriendSuggestion>,
): FriendSuggestions => ({items, fetched_at: 1000});

const idsOf = (
  stored: FriendSuggestions | undefined,
  users: UserDataList | undefined = makeUsers(),
) => getSuggestedPeople(stored, ME, users).map(({userID}) => userID);

describe('getSuggestedPeople', () => {
  it('is in the server’s order, whatever the order of the map', () => {
    expect(
      idsOf(suggestions({eve: item(2), cat: item(1), dan: item(0)})),
    ).toEqual(['dan', 'cat', 'eve']);
  });

  it('says who they are and who is shared', () => {
    expect(
      getSuggestedPeople(
        suggestions({
          cat: item(0, {
            mutual_friend_count: 4,
            mutual_friend_ids: ['bob', 'ann', 'unknown'],
          }),
        }),
        ME,
        makeUsers({friends: {ann: true, bob: true, unknown: true}}),
      ),
    ).toEqual([
      {
        userID: 'cat',
        name: 'Cat',
        photoUrl: 'Cat.webp',
        friendCount: 4,
        friendIDs: ['bob', 'ann', 'unknown'],
        friendNames: ['Bob', 'Ann'],
        isAsked: false,
        suggestion: item(0, {
          mutual_friend_count: 4,
          mutual_friend_ids: ['bob', 'ann', 'unknown'],
        }),
      },
    ]);
  });

  it('doesn’t name somebody who is no longer a friend', () => {
    const [person] = getSuggestedPeople(
      suggestions({cat: item(0, {mutual_friend_ids: ['bob', 'ann']})}),
      ME,
      makeUsers({friends: {ann: true}}),
    );
    expect(person.friendNames).toEqual(['Ann']);
  });

  it.each<[string, Partial<UserData>]>([
    ['a friend', {friends: {cat: true}}],
    ['somebody blocked', {blocked: {cat: true}}],
    [
      'one whose request is waiting',
      {friend_requests: {cat: CONST.FRIEND_REQUEST_STATUS.RECEIVED}},
    ],
    [
      'one asked somewhere else',
      {friend_requests: {cat: CONST.FRIEND_REQUEST_STATUS.SENT}},
    ],
  ])('leaves out %s', (_who, me) => {
    const stored = suggestions({cat: item(0), dan: item(1)});
    expect(idsOf(stored)).toEqual(['cat', 'dan']);
    expect(idsOf(stored, makeUsers(me))).toEqual(['dan']);
  });

  it('leaves out the user and people without a name or a shared friend', () => {
    const users = {
      ...makeUsers(),
      blank: makePerson('  '),
      profileless: {},
    } as unknown as UserDataList;
    expect(
      idsOf(
        suggestions({
          [ME]: item(0),
          blank: item(1),
          profileless: item(2),
          unheard: item(3),
          eve: item(4, {mutual_friend_count: 0, mutual_friend_ids: []}),
          cat: item(5),
        }),
        users,
      ),
    ).toEqual(['cat']);
  });

  it('keeps somebody asked from the row in their place, as asked', () => {
    const people = getSuggestedPeople(
      suggestions({cat: item(0, {is_asked: true}), dan: item(1)}),
      ME,
      makeUsers({friend_requests: {cat: CONST.FRIEND_REQUEST_STATUS.SENT}}),
    );
    expect(people.map(({userID, isAsked}) => [userID, isAsked])).toEqual([
      ['cat', true],
      ['dan', false],
    ]);
  });

  // The answer that was on its way has somebody else with their rank.
  it('keeps their place when the day’s answer gives it to another', () => {
    const asked = item(1, {is_asked: true});
    const me = makeUsers({
      friend_requests: {eve: CONST.FRIEND_REQUEST_STATUS.SENT},
    });
    expect(
      idsOf(suggestions({cat: item(0), dan: item(1), eve: asked}), me),
    ).toEqual(['cat', 'eve', 'dan']);
    expect(
      idsOf(suggestions({eve: asked, dan: item(1), cat: item(0)}), me),
    ).toEqual(['cat', 'eve', 'dan']);
  });

  it('drops them once they accept, or ask themselves', () => {
    const stored = suggestions({cat: item(0, {is_asked: true})});
    expect(idsOf(stored, makeUsers({friends: {cat: true}}))).toEqual([]);
    expect(
      idsOf(
        stored,
        makeUsers({
          friend_requests: {cat: CONST.FRIEND_REQUEST_STATUS.RECEIVED},
        }),
      ),
    ).toEqual([]);
  });

  it('is nobody while hidden, switched off or not loaded', () => {
    const stored = suggestions({cat: item(0)});
    expect(idsOf({...stored, snoozed_until: 5000})).toEqual([]);
    expect(idsOf({...stored, is_off: true})).toEqual([]);
    expect(idsOf(undefined)).toEqual([]);
    expect(idsOf({fetched_at: 1000})).toEqual([]);
    expect(getSuggestedPeople(stored, ME, undefined)).toEqual([]);
    expect(getSuggestedPeople(stored, ME, {})).toEqual([]);
  });
});
