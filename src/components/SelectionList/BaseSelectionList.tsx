import {useFocusEffect, useIsFocused} from '@react-navigation/native';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  SectionList as RNSectionList,
  TextInput as RNTextInput,
  SectionListData,
  SectionListRenderItemInfo,
} from 'react-native';
import {View} from 'react-native';
import SafeAreaConsumer from '@components/SafeAreaConsumer';
import SectionList from '@components/SectionList';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useActiveElementRole from '@hooks/useActiveElementRole';
import useArrowKeyFocusManager from '@hooks/useArrowKeyFocusManager';
import useKeyboardShortcut from '@hooks/useKeyboardShortcut';
import useKeyboardState from '@hooks/useKeyboardState';
import usePrevious from '@hooks/usePrevious';
import useSingleExecution from '@hooks/useSingleExecution';
import useThemeStyles from '@hooks/useThemeStyles';
import getSectionsWithIndexOffset from '@libs/getSectionsWithIndexOffset';
import Log from '@libs/Log';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import arraysEqual from '@src/utils/arraysEqual';
import type {
  BaseSelectionListProps,
  ButtonOrCheckBoxRoles,
  FlattenedSectionsReturn,
  ListItem,
  SectionWithIndexOffset,
} from './types';

function BaseSelectionList<TItem extends ListItem>({
  sections,
  ListItem,
  onSelectRow,
  textInputLabel = '',
  textInputValue = '',
  onChangeText,
  initiallyFocusedOptionKey = '',
  onScroll,
  onScrollBeginDrag,
  headerMessage = '',
  shouldShowTooltips = true,
}: BaseSelectionListProps<TItem>) {
  const styles = useThemeStyles();
  const listRef = useRef<RNSectionList<TItem, SectionWithIndexOffset>>(null);
  const innerTextInputRef = useRef<RNTextInput | null>(null);
  const focusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldShowTextInput = !!textInputLabel;
  const activeElementRole = useActiveElementRole();
  const isFocused = useIsFocused();
  const [isInitialSectionListRender, setIsInitialSectionListRender] =
    useState(true);
  const {isKeyboardShown} = useKeyboardState();
  const isTextInputFocusedRef = useRef<boolean>(false);
  const {singleExecution} = useSingleExecution();

  /**
   * Iterates through the sections and items inside each section, and builds these arrays along the way:
   * - `allOptions`: Contains all the items in the list, flattened, regardless of section
   * - `selectedOptions`: Contains the selected items
   * - `disabledArrowKeyOptionsIndexes`: Contains the indexes of the items the arrow keys skip
   * - `itemLayouts`: Contains the layout information for each item, header and footer in the list,
   * so we can calculate the position of any given item when scrolling programmatically
   */
  const flattenedSections = useMemo<FlattenedSectionsReturn<TItem>>(() => {
    const allOptions: TItem[] = [];

    const disabledArrowKeyOptionsIndexes: number[] = [];

    let offset = 0;
    const itemLayouts = [{length: 0, offset}];

    const selectedOptions: TItem[] = [];

    sections.forEach((section, sectionIndex) => {
      // Sections show no header, but scrolling to a row has always left this room for one
      const sectionHeaderHeight = variables.optionsListSectionHeaderHeight;
      itemLayouts.push({length: sectionHeaderHeight, offset});
      offset += sectionHeaderHeight;

      section.data.forEach((item, optionIndex) => {
        if (section.isDisabled) {
          disabledArrowKeyOptionsIndexes.push(allOptions.length);
        }

        // Add item to the general flattened array
        allOptions.push({
          ...item,
          sectionIndex,
          index: optionIndex,
        });

        // Account for the height of the item in getItemLayout
        itemLayouts.push({length: variables.optionRowHeight, offset});
        offset += variables.optionRowHeight;

        if (
          item.isSelected &&
          !selectedOptions.find(option => option.keyForList === item.keyForList)
        ) {
          selectedOptions.push(item);
        }
      });

      // We're not rendering any section footer, but we need to push to the array
      // because React Native accounts for it in getItemLayout
      itemLayouts.push({length: 0, offset});
    });

    // We're not rendering the list footer, but we need to push to the array
    // because React Native accounts for it in getItemLayout
    itemLayouts.push({length: 0, offset});

    if (selectedOptions.length > 1) {
      Log.alert(
        'Dev error: SelectionList - multiple items are selected. Please make your list have only 1 item with `isSelected: true`.',
      );
    }

    return {
      allOptions,
      selectedOptions,
      disabledArrowKeyOptionsIndexes,
      itemLayouts,
    };
  }, [sections]);

  const sectionsWithIndexOffset = useMemo(
    () => getSectionsWithIndexOffset(sections),
    [sections],
  );

  // Disable `Enter` shortcut if the active element is a button or checkbox
  const disableEnterShortcut =
    activeElementRole &&
    [CONST.ROLE.BUTTON, CONST.ROLE.CHECKBOX].includes(
      activeElementRole as ButtonOrCheckBoxRoles,
    );

  /**
   * Scrolls to the desired item index in the section list
   *
   * @param index - the index of the item to scroll to
   * @param animated - whether to animate the scroll
   */
  const scrollToIndex = useCallback(
    (index: number, animated = true) => {
      const item = flattenedSections.allOptions[index];

      if (!listRef.current || !item) {
        return;
      }

      const itemIndex = item.index ?? -1;
      const sectionIndex = item.sectionIndex ?? -1;

      listRef.current.scrollToLocation({
        sectionIndex,
        itemIndex,
        animated,
        viewOffset: variables.contentHeaderHeight,
      });
    },

    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
    [flattenedSections.allOptions],
  );

  const [disabledArrowKeyIndexes, setDisabledArrowKeyIndexes] = useState(
    flattenedSections.disabledArrowKeyOptionsIndexes,
  );
  useEffect(() => {
    if (
      arraysEqual(
        disabledArrowKeyIndexes,
        flattenedSections.disabledArrowKeyOptionsIndexes,
      )
    ) {
      return;
    }

    setDisabledArrowKeyIndexes(
      flattenedSections.disabledArrowKeyOptionsIndexes,
    );
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, [flattenedSections.disabledArrowKeyOptionsIndexes]);

  // If `initiallyFocusedOptionKey` is not passed, we fall back to `-1`, to avoid showing the highlight on the first member
  const [focusedIndex, setFocusedIndex] = useArrowKeyFocusManager({
    initialFocusedIndex: flattenedSections.allOptions.findIndex(
      option => option.keyForList === initiallyFocusedOptionKey,
    ),
    maxIndex: flattenedSections.allOptions.length - 1,
    disabledIndexes: disabledArrowKeyIndexes,
    isActive: isFocused,
    onFocusedIndexChange: (index: number) => {
      scrollToIndex(index, true);
    },
    isFocused,
  });

  const selectFocusedOption = () => {
    const focusedOption = flattenedSections.allOptions[focusedIndex];

    if (!focusedOption) {
      return;
    }

    onSelectRow(focusedOption);
  };

  /**
   * This function is used to compute the layout of any given item in our list.
   * We need to implement it so that we can programmatically scroll to items outside the virtual render window of the SectionList.
   *
   * @param data - This is the same as the data we pass into the component
   * @param flatDataArrayIndex - This index is provided by React Native, and refers to a flat array with data from all the sections. This flat array has some quirks:
   *
   *     1. It ALWAYS includes a list header and a list footer, even if we don't provide/render those.
   *     2. Each section includes a header, even if we don't provide/render one.
   *
   *     For example, given a list with two sections, two items in each section, no header, no footer, and no section headers, the flat array might look something like this:
   *
   *     [{header}, {sectionHeader}, {item}, {item}, {sectionHeader}, {item}, {item}, {footer}]
   */
  const getItemLayout = (
    data: Array<SectionListData<TItem, SectionWithIndexOffset>> | null,
    flatDataArrayIndex: number,
  ) => {
    const targetItem = flattenedSections.itemLayouts[flatDataArrayIndex];

    if (!targetItem) {
      return {
        length: 0,
        offset: 0,
        index: flatDataArrayIndex,
      };
    }

    return {
      length: targetItem.length,
      offset: targetItem.offset,
      index: flatDataArrayIndex,
    };
  };

  const renderItem = ({
    item,
    index,
    section,
  }: SectionListRenderItemInfo<TItem, SectionWithIndexOffset>) => {
    const normalizedIndex = index + (section?.indexOffset ?? 0);
    const isDisabled = !!section.isDisabled;
    const isItemFocused =
      (!isDisabled || !!item.isSelected) && focusedIndex === normalizedIndex;
    // We only create tooltips for the first 10 users or so
    const showTooltip = shouldShowTooltips && normalizedIndex < 10;

    return (
      <ListItem
        item={item}
        isFocused={isItemFocused}
        isDisabled={isDisabled}
        showTooltip={showTooltip}
        onSelectRow={() => {
          singleExecution(() => {
            onSelectRow(item);
          })();
        }}
        onFocus={() => {
          if (isDisabled) {
            return;
          }
          setFocusedIndex(normalizedIndex);
        }}
        shouldSyncFocus={!isTextInputFocusedRef.current}
      />
    );
  };

  const scrollToFocusedIndexOnFirstRender = useCallback(() => {
    if (!isInitialSectionListRender) {
      return;
    }
    scrollToIndex(focusedIndex, false);
    setIsInitialSectionListRender(false);
  }, [focusedIndex, isInitialSectionListRender, scrollToIndex]);

  const updateAndScrollToFocusedIndex = useCallback(
    (newFocusedIndex: number) => {
      setFocusedIndex(newFocusedIndex);
      scrollToIndex(newFocusedIndex, true);
    },
    [scrollToIndex, setFocusedIndex],
  );

  /** Function to focus text input */
  const focusTextInput = useCallback(() => {
    if (!innerTextInputRef.current) {
      return;
    }

    innerTextInputRef.current.focus();
  }, []);

  /** Focuses the text input when the component comes into focus and after any navigation animations finish. */
  useFocusEffect(
    useCallback(() => {
      if (shouldShowTextInput) {
        focusTimeoutRef.current = setTimeout(
          focusTextInput,
          CONST.ANIMATED_TRANSITION,
        );
      }

      return () =>
        focusTimeoutRef.current && clearTimeout(focusTimeoutRef.current);
    }, [shouldShowTextInput, focusTextInput]),
  );

  const prevTextInputValue = usePrevious(textInputValue);
  const prevSelectedOptionsLength = usePrevious(
    flattenedSections.selectedOptions.length,
  );
  const prevAllOptionsLength = usePrevious(flattenedSections.allOptions.length);

  useEffect(() => {
    // Avoid changing focus if the textInputValue remains unchanged.
    if (
      (prevTextInputValue === textInputValue &&
        flattenedSections.selectedOptions.length ===
          prevSelectedOptionsLength) ||
      flattenedSections.allOptions.length === 0
    ) {
      return;
    }
    // Remove the focus if the search input is empty or selected options length is changed (and allOptions length remains the same)
    // else focus on the first non disabled item
    const newSelectedIndex =
      textInputValue === '' ||
      (flattenedSections.selectedOptions.length !== prevSelectedOptionsLength &&
        prevAllOptionsLength === flattenedSections.allOptions.length)
        ? -1
        : 0;

    updateAndScrollToFocusedIndex(newSelectedIndex);
  }, [
    flattenedSections.allOptions.length,
    flattenedSections.selectedOptions.length,
    prevTextInputValue,
    textInputValue,
    updateAndScrollToFocusedIndex,
    prevSelectedOptionsLength,
    prevAllOptionsLength,
  ]);

  /** Selects row when pressing Enter */
  useKeyboardShortcut(CONST.KEYBOARD_SHORTCUTS.ENTER, selectFocusedOption, {
    captureOnInputs: true,
    shouldBubble: !flattenedSections.allOptions[focusedIndex],
    isActive: !disableEnterShortcut && isFocused,
  });

  /** Selects row when pressing CTRL (CMD) + Enter too */
  useKeyboardShortcut(
    CONST.KEYBOARD_SHORTCUTS.CTRL_ENTER,
    selectFocusedOption,
    {
      captureOnInputs: true,
      shouldBubble: !flattenedSections.allOptions[focusedIndex],
      isActive: isFocused,
    },
  );

  return (
    <SafeAreaConsumer>
      {({safeAreaPaddingBottomStyle}) => (
        <View
          style={[
            styles.flex1,
            !isKeyboardShown && safeAreaPaddingBottomStyle,
          ]}>
          {shouldShowTextInput && (
            <View style={[styles.ph5, styles.pb3]}>
              <TextInput
                ref={element => {
                  innerTextInputRef.current = element as RNTextInput;
                }}
                onFocus={() => (isTextInputFocusedRef.current = true)}
                onBlur={() => (isTextInputFocusedRef.current = false)}
                label={textInputLabel}
                accessibilityLabel={textInputLabel}
                role={CONST.ROLE.PRESENTATION}
                value={textInputValue}
                onChangeText={onChangeText}
                inputMode={CONST.INPUT_MODE.TEXT}
                selectTextOnFocus
                spellCheck={false}
                onSubmitEditing={selectFocusedOption}
                blurOnSubmit={!!flattenedSections.allOptions.length}
                testID="selection-list-text-input"
              />
            </View>
          )}
          {!!headerMessage && (
            <View style={[styles.ph5, styles.pb5]}>
              <Text
                style={[
                  styles.textLabel,
                  styles.colorMuted,
                  styles.minHeight5,
                ]}>
                {headerMessage}
              </Text>
            </View>
          )}
          {flattenedSections.allOptions.length > 0 && (
            <SectionList
              removeClippedSubviews
              ref={listRef}
              sections={sectionsWithIndexOffset}
              stickySectionHeadersEnabled={false}
              renderItem={renderItem}
              getItemLayout={getItemLayout}
              onScroll={onScroll}
              onScrollBeginDrag={onScrollBeginDrag}
              keyExtractor={(item, index) => item.keyForList ?? `${index}`}
              extraData={focusedIndex}
              // the only valid values on the new arch are "white", "black", and "default", other values will cause a crash
              indicatorStyle="white"
              keyboardShouldPersistTaps="always"
              showsVerticalScrollIndicator
              initialNumToRender={12}
              maxToRenderPerBatch={CONST.MAX_TO_RENDER_PER_BATCH.DEFAULT}
              windowSize={5}
              updateCellsBatchingPeriod={50}
              viewabilityConfig={{viewAreaCoveragePercentThreshold: 95}}
              testID="selection-list"
              onLayout={scrollToFocusedIndexOnFirstRender}
              style={isInitialSectionListRender && styles.opacity0}
            />
          )}
        </View>
      )}
    </SafeAreaConsumer>
  );
}

BaseSelectionList.displayName = 'BaseSelectionList';

export default BaseSelectionList;
