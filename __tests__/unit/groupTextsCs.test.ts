/**
 * The Czech texts of groups whose words change with a number or with how many
 * people are named (`src/languages/cs_cz.ts`).
 */
import csCz from '@src/languages/cs_cz';

const {groups, notificationCenter} = csCz;

describe('people who are not friends', () => {
  const SE = [
    2, 3, 4, 6, 7, 13, 14, 16, 17, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39,
  ];

  it.each(Array.from({length: 39}, (_, index) => index + 1))(
    'has the right preposition for %i',
    count => {
      const preposition = SE.includes(count) ? 'Se' : 'S';
      const people = count === 1 ? 'člověkem' : 'lidmi';
      expect(groups.page.nonFriends({count})).toMatch(
        new RegExp(`^${preposition} ${count} ${people} odsud nejste přátelé`),
      );
    },
  );
});

describe('what the group drinks', () => {
  it.each([
    [1, 'Pivo: 1 člověk'],
    [2, 'Pivo: 2 lidé'],
    [5, 'Pivo: 5 lidí'],
  ])('says that %i counts people', (count, text) => {
    expect(groups.month.drink.beer({count})).toBe(text);
  });
});

describe('friends in a group to join', () => {
  it.each([
    [['Kuba Dvořák'], 0, 'Z vašich přátel je tu Kuba Dvořák.'],
    [['Kuba', 'Terka'], 0, 'Vaši přátelé tady: Kuba, Terka.'],
    [['Kuba', 'Terka'], 1, 'Z vašich přátel tu jsou Kuba, Terka a 1 další.'],
    [['Kuba', 'Terka'], 5, 'Z vašich přátel tu jsou Kuba, Terka a 5 dalších.'],
  ])('reads well for %j and %i more', (names, otherCount, text) => {
    expect(groups.join.friendsInIt({names, otherCount})).toBe(text);
  });
});

describe('texts under or around a name', () => {
  it('start with the verb, so a long name cuts only itself', () => {
    expect(groups.invites.invitedYou({displayName: 'Kuba Dvořák'})).toBe(
      'Zve vás Kuba Dvořák',
    );
  });

  it('go on from the name a notification has for its title', () => {
    const {text} = notificationCenter;
    expect(text.groupInvite({groupName: 'Pivaři'})).toBe(
      'Zve vás do party Pivaři',
    );
    expect(text.groupMemberJoined({groupName: 'Pivaři'})).toBe(
      'Nově v partě Pivaři',
    );
  });
});
