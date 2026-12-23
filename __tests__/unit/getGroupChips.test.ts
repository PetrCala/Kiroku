/** Picking everybody from a group at once (docs/groups.md, 4.8). */
import getGroupChips from '@components/Groups/getGroupChips';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {buildGroupListItem, KUBA, TERKA} from '../utils/groupFixtures';

const EVA = 'eva';
const GROUPS = [
  {
    ...buildGroupListItem({
      name: 'Pivaři',
      friend_ids: {[KUBA]: true, [TERKA]: true, [EVA]: true},
    }),
    groupID: 'a',
  },
  {
    ...buildGroupListItem({name: 'Práce', friend_ids: {[EVA]: true}}),
    groupID: 'b',
  },
];

function chipsFor({
  selected = [],
  unavailable = [],
  friendIDs = [KUBA, TERKA, EVA],
  limit = 10,
}: {
  selected?: UserID[];
  unavailable?: UserID[];
  friendIDs?: UserID[];
  limit?: number;
} = {}) {
  return getGroupChips({
    groups: GROUPS,
    friendIDs,
    selected,
    canSelect: userID => !unavailable.includes(userID),
    limit,
  });
}

describe('getGroupChips', () => {
  it('picks everybody who can be, on top of who is picked already', () => {
    const [chip] = chipsFor({selected: ['otto', KUBA], unavailable: [EVA]});
    expect(chip).toMatchObject({isPicked: false, isDisabled: false});
    expect(chip.nextSelected).toEqual(['otto', KUBA, TERKA]);
  });

  it('takes them back at a second tap, and leaves the others picked', () => {
    const [chip] = chipsFor({
      selected: ['otto', KUBA, TERKA],
      unavailable: [EVA],
    });
    expect(chip.isPicked).toBe(true);
    expect(chip.nextSelected).toEqual(['otto']);
  });

  it('picks as many as there is room for', () => {
    const [chip] = chipsFor({selected: ['otto'], limit: 2});
    expect(chip.nextSelected).toHaveLength(2);
    const [full] = chipsFor({selected: ['otto', KUBA], limit: 2});
    expect(full).toMatchObject({isPicked: false, isDisabled: true});
  });

  it('is off when nobody in it can be picked', () => {
    const [, chip] = chipsFor({unavailable: [EVA]});
    expect(chip).toMatchObject({
      groupID: 'b',
      isPicked: false,
      isDisabled: true,
    });
  });

  it('goes by the friend list as it is now', () => {
    expect(chipsFor({friendIDs: [KUBA]})).toHaveLength(1);
    expect(chipsFor({friendIDs: [KUBA]})[0].nextSelected).toEqual([KUBA]);
    expect(chipsFor({friendIDs: []})).toEqual([]);
  });
});
