import {addGroupToSelection} from '@libs/GroupUtils';
import type {GroupListEntry} from '@libs/GroupUtils';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** One of the user's groups over a list of friends to pick from. */
type GroupChip = Pick<GroupListEntry, 'groupID' | 'name' | 'icon'> & {
  /** Whether everybody in it who can be picked is */
  isPicked: boolean;

  /** Whether a tap would change nothing: nobody can be picked, or no more fit */
  isDisabled: boolean;

  /** Who is picked after a tap */
  nextSelected: UserID[];
};

type GetGroupChipsParams = {
  groups: GroupListEntry[];

  /** The user's friends right now, without the blocked ones */
  friendIDs: UserID[];

  /** Who is picked */
  selected: UserID[];

  canSelect: (userID: UserID) => boolean;

  /** How many can be picked in all */
  limit: number;
};

/**
 * The groups that make picking faster (docs/groups.md, 4.8): a tap picks
 * everybody in one who can be, and another tap takes them back. A group without
 * a friend of the user's in it isn't there.
 */
function getGroupChips({
  groups,
  friendIDs,
  selected,
  canSelect,
  limit,
}: GetGroupChipsParams): GroupChip[] {
  const areFriends = new Set(friendIDs);
  return groups.flatMap(({groupID, name, icon, friend_ids: listedIDs}) => {
    const inGroup = Object.keys(listedIDs ?? {}).filter(friendID =>
      areFriends.has(friendID),
    );
    if (inGroup.length === 0) {
      return [];
    }
    const selectable = inGroup.filter(canSelect);
    const isPicked =
      selectable.length > 0 &&
      selectable.every(friendID => selected.includes(friendID));
    const nextSelected = isPicked
      ? selected.filter(friendID => !selectable.includes(friendID))
      : addGroupToSelection(selected, inGroup, canSelect, limit);
    return [
      {
        groupID,
        name,
        icon,
        isPicked,
        isDisabled: nextSelected.length === selected.length,
        nextSelected,
      },
    ];
  });
}

export default getGroupChips;
export type {GroupChip};
