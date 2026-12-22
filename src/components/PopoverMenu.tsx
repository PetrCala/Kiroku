import type {ReactNode, RefObject} from 'react';
import React, {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import useArrowKeyFocusManager from '@hooks/useArrowKeyFocusManager';
import useKeyboardShortcut from '@hooks/useKeyboardShortcut';
import useThemeStyles from '@hooks/useThemeStyles';
import type BaseModalProps from '@components/Modal/types';
import CONST from '@src/CONST';
import type {AnchorPosition} from '@src/styles';
import type AnchorAlignment from '@src/types/utils/AnchorAlignment';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import * as KirokuIcons from './Icon/KirokuIcons';
import type {MenuItemProps} from './MenuItem';
import MenuItem from './MenuItem';
import PopoverWithMeasuredContent from './PopoverWithMeasuredContent';
import Text from './Text';

type PopoverMenuItem = MenuItemProps & {
  /** Text label */
  text: string;

  /** A callback triggered when this item is selected */
  onSelected?: () => void;

  /** Sub menu items to be rendered after a menu item is selected */
  subMenuItems?: PopoverMenuItem[];

  /** Determines whether the menu item is disabled or not */
  disabled?: boolean;
};

type PopoverModalProps = Pick<
  BaseModalProps,
  'animationIn' | 'animationOut' | 'animationInTiming'
>;

type PopoverMenuProps = Partial<PopoverModalProps> & {
  /** Callback method fired when the user requests to close the modal */
  onClose: () => void;

  /** State that determines whether to display the modal or not */
  isVisible: boolean;

  /** Callback to fire when a CreateMenu item is selected */
  onItemSelected: (selectedItem: PopoverMenuItem, index: number) => void;

  /** Menu items to be rendered on the list */
  menuItems: PopoverMenuItem[];

  /** Optional non-interactive text to display as a header for any create menu */
  headerText?: string;

  /** What to show above the items, where a line of `headerText` won't do */
  header?: ReactNode;

  /** Whether disable the animations */
  disableAnimation?: boolean;

  /** The horizontal and vertical anchors points for the popover */
  anchorPosition: AnchorPosition;

  /** Ref of the anchor */
  anchorRef: RefObject<View | HTMLDivElement | null>;

  /** Where the popover should be positioned relative to the anchor points. */
  anchorAlignment?: AnchorAlignment;

  /** Whether we don't want to show overlay */
  withoutOverlay?: boolean;

  /** Should we announce the Modal visibility changes? */
  shouldSetModalVisibility?: boolean;

  /** Whether we want to show the popover on the right side of the screen */
  fromSidebarMediumScreen?: boolean;

  /** Render the menu surface as an iOS 26 liquid-glass material (no-op without
   *  Liquid Glass support). Opt-in per caller; defaults off. */
  shouldUseGlassBackground?: boolean;
};

function PopoverMenu({
  menuItems,
  onItemSelected,
  isVisible,
  anchorPosition,
  anchorRef,
  onClose,
  headerText,
  header,
  fromSidebarMediumScreen,
  anchorAlignment = {
    horizontal: CONST.MODAL.ANCHOR_ORIGIN_HORIZONTAL.LEFT,
    vertical: CONST.MODAL.ANCHOR_ORIGIN_VERTICAL.BOTTOM,
  },
  animationIn = 'fadeIn',
  animationOut = 'fadeOut',
  animationInTiming = CONST.ANIMATED_TRANSITION,
  disableAnimation = true,
  withoutOverlay = false,
  shouldSetModalVisibility = true,
  shouldUseGlassBackground = false,
}: PopoverMenuProps) {
  const styles = useThemeStyles();
  const {shouldUseNarrowLayout} = useResponsiveLayout();
  const selectedItemIndex = useRef<number | null>(null);

  const [currentMenuItems, setCurrentMenuItems] = useState(menuItems);
  const [enteredSubMenuIndexes, setEnteredSubMenuIndexes] = useState<number[]>(
    [],
  );

  const [focusedIndex, setFocusedIndex] = useArrowKeyFocusManager({
    initialFocusedIndex: -1,
    maxIndex: currentMenuItems.length - 1,
    isActive: isVisible,
  });

  const selectItem = (index: number) => {
    const selectedItem = currentMenuItems[index];
    if (selectedItem?.subMenuItems) {
      setCurrentMenuItems([...selectedItem.subMenuItems]);
      setEnteredSubMenuIndexes([...enteredSubMenuIndexes, index]);
    } else {
      onItemSelected(selectedItem, index);
      selectedItemIndex.current = index;
    }
  };

  const getPreviousSubMenu = () => {
    let currentItems = menuItems;
    for (let i = 0; i < enteredSubMenuIndexes.length - 1; i++) {
      const nextItems = currentItems[enteredSubMenuIndexes[i]].subMenuItems;
      if (!nextItems) {
        return currentItems;
      }
      currentItems = nextItems;
    }
    return currentItems;
  };

  const renderBackButtonItem = () => {
    const previousMenuItems = getPreviousSubMenu();
    const previouslySelectedItem =
      previousMenuItems[
        enteredSubMenuIndexes[enteredSubMenuIndexes.length - 1]
      ];

    return (
      <MenuItem
        key={previouslySelectedItem.text}
        icon={KirokuIcons.ArrowBack}
        iconFill="gray"
        title={previouslySelectedItem.text}
        shouldCheckActionAllowedOnPress={false}
        description={previouslySelectedItem.description}
        onPress={() => {
          setCurrentMenuItems(previousMenuItems);
          enteredSubMenuIndexes.splice(-1);
        }}
      />
    );
  };

  useKeyboardShortcut(
    CONST.KEYBOARD_SHORTCUTS.ENTER,
    () => {
      if (focusedIndex === -1) {
        return;
      }
      selectItem(focusedIndex);
      setFocusedIndex(-1); // Reset the focusedIndex on selecting any menu
    },
    {isActive: isVisible},
  );

  const onModalHide = () => {
    setFocusedIndex(-1);
    if (selectedItemIndex.current !== null) {
      currentMenuItems[selectedItemIndex.current].onSelected?.();
      selectedItemIndex.current = null;
    }
  };

  useEffect(() => {
    if (menuItems.length === 0) {
      return;
    }
    setEnteredSubMenuIndexes([]);
    setCurrentMenuItems(menuItems);
  }, [menuItems]);

  return (
    <PopoverWithMeasuredContent
      anchorPosition={anchorPosition}
      anchorRef={anchorRef}
      anchorAlignment={anchorAlignment}
      onClose={() => {
        setCurrentMenuItems(menuItems);
        setEnteredSubMenuIndexes([]);
        onClose();
      }}
      isVisible={isVisible}
      onModalHide={onModalHide}
      animationIn={animationIn}
      animationOut={animationOut}
      animationInTiming={animationInTiming}
      disableAnimation={disableAnimation}
      fromSidebarMediumScreen={fromSidebarMediumScreen}
      withoutOverlay={withoutOverlay}
      shouldSetModalVisibility={shouldSetModalVisibility}
      shouldUseGlassBackground={shouldUseGlassBackground}>
      <View style={shouldUseNarrowLayout ? {} : styles.createMenuContainer}>
        {!!headerText && (
          <Text style={[styles.createMenuHeaderText, styles.ml3]}>
            {headerText}
          </Text>
        )}
        {header}
        {enteredSubMenuIndexes.length > 0 && renderBackButtonItem()}
        {currentMenuItems.map((item, menuIndex) => (
          <MenuItem
            key={item.text}
            icon={item.icon}
            iconWidth={item.iconWidth}
            iconHeight={item.iconHeight}
            iconFill={item.iconFill}
            contentFit={item.contentFit}
            title={item.text}
            titleStyle={item.titleStyle}
            shouldCheckActionAllowedOnPress={false}
            description={item.description}
            numberOfLinesDescription={item.numberOfLinesDescription}
            onPress={() => selectItem(menuIndex)}
            focused={focusedIndex === menuIndex}
            displayInDefaultIconColor={item.displayInDefaultIconColor}
            shouldShowRightIcon={item.shouldShowRightIcon}
            iconRight={item.iconRight}
            shouldPutLeftPaddingWhenNoIcon={item.shouldPutLeftPaddingWhenNoIcon}
            label={item.label}
            isLabelHoverable={item.isLabelHoverable}
            floatRightAvatars={item.floatRightAvatars}
            floatRightAvatarSize={item.floatRightAvatarSize}
            shouldShowSubscriptRightAvatar={item.shouldShowSubscriptRightAvatar}
            disabled={item.disabled}
          />
        ))}
      </View>
    </PopoverWithMeasuredContent>
  );
}

PopoverMenu.displayName = 'PopoverMenu';

export default React.memo(PopoverMenu);
export type {PopoverMenuItem, PopoverMenuProps};
