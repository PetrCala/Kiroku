import type {SectionListData, StyleProp, ViewStyle} from 'react-native';
import type ChildrenProps from '@src/types/utils/ChildrenProps';
import type RadioListItem from './RadioListItem';

type ListItem = {
  /** Text to display */
  text?: string;

  /** Key used internally by React */
  keyForList?: string | null;

  /** Whether this option is selected */
  isSelected?: boolean;

  /** Represents the index of the section it came from  */
  sectionIndex?: number;

  /** Represents the index of the option within the section it came from */
  index?: number;
};

type CommonListItemProps<TItem extends ListItem> = {
  /** The section list item */
  item: TItem;

  /** Whether this item is focused (for arrow key controls) */
  isFocused?: boolean;

  /** Whether this item is disabled */
  isDisabled?: boolean;

  /** Callback to fire when the item is pressed */
  onSelectRow: (item: TItem) => void;

  /** Handles what to do when the item is focused */
  onFocus?: () => void;

  /**
   * Whether the focus on the element should be synchronized. For example it should be set to false when the text input above list items is currently focused.
   * When we type something into the text input, the first element found is focused, in this situation we should not synchronize the focus on the element because we will lose the focus from the text input.
   */
  shouldSyncFocus?: boolean;
};

type BaseListItemProps<TItem extends ListItem> = CommonListItemProps<TItem> &
  ChildrenProps & {
    /** Styles for the wrapper view */
    wrapperStyle?: StyleProp<ViewStyle>;
  };

type RadioListItemProps<TItem extends ListItem> = CommonListItemProps<TItem> & {
  /** Whether this item should show Tooltip */
  showTooltip: boolean;
};

type ValidListItem = typeof RadioListItem;

type SectionWithIndexOffset = {
  /** Whether this section items disabled for selection */
  isDisabled?: boolean;

  /** The initial index of this section given the total number of options in each section's data array */
  indexOffset?: number;
};

type SectionListDataType<TItem extends ListItem> = SectionListData<
  TItem,
  SectionWithIndexOffset
>;

type BaseSelectionListProps<TItem extends ListItem> = {
  /** Sections for the section list */
  sections: Array<SectionListDataType<TItem>>;

  /** Default renderer for every item in the list */
  ListItem: ValidListItem;

  /** Callback to fire when a row is pressed */
  onSelectRow: (item: TItem) => void;

  /** Label for the text input. Without one there is no text input */
  textInputLabel?: string;

  /** Value for the text input */
  textInputValue?: string;

  /** Callback to fire when the text input changes */
  onChangeText?: (text: string) => void;

  /** Item `keyForList` to focus initially */
  initiallyFocusedOptionKey?: string | null;

  /** Callback to fire when the list is scrolled */
  onScroll?: () => void;

  /** Callback to fire when the list is scrolled and the user begins dragging */
  onScrollBeginDrag?: () => void;

  /** Message to display at the top of the list */
  headerMessage?: string;

  /** Whether tooltips should be shown */
  shouldShowTooltips?: boolean;
};

type ItemLayout = {
  length: number;
  offset: number;
};

type FlattenedSectionsReturn<TItem extends ListItem> = {
  allOptions: TItem[];
  selectedOptions: TItem[];
  disabledArrowKeyOptionsIndexes: number[];
  itemLayouts: ItemLayout[];
};

type ButtonOrCheckBoxRoles = 'button' | 'checkbox';

export type {
  BaseListItemProps,
  BaseSelectionListProps,
  ButtonOrCheckBoxRoles,
  FlattenedSectionsReturn,
  ListItem,
  RadioListItemProps,
  SectionListDataType,
  SectionWithIndexOffset,
};
