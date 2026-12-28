import React from 'react';
import type {RefObject} from 'react';
import type {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import useLocalize from '@hooks/useLocalize';

// The menu is docked at the bottom on every width, so this is never read.
const MENU_POSITION = {horizontal: 0, vertical: 0};

type PhotoSourceMenuProps = {
  isVisible: boolean;
  onClose: () => void;

  /** The view that opened the menu. */
  anchorRef: RefObject<View | null>;

  /**
   * Whether the pickers have to open inside the tap that chose them, as a
   * browser demands (`PhotoPicker.mustOpenOnTap`).
   */
  opensOnTap: boolean;

  onTakePhoto: () => void;
  onChooseFromLibrary: () => void;
};

/** Where a new photo comes from: the camera or the library. */
function PhotoSourceMenu({
  isVisible,
  onClose,
  anchorRef,
  opensOnTap,
  onTakePhoto,
  onChooseFromLibrary,
}: PhotoSourceMenuProps) {
  const {translate} = useLocalize();

  // On a phone each picker opens once the menu has closed (`onSelected` runs
  // on its hide), since iOS won't present one sheet while another is leaving.
  // A browser opens a file dialog only from the tap itself, so there the
  // picker opens on the press (`onItemSelected`).
  const actions = [onTakePhoto, onChooseFromLibrary];
  const menuItems: PopoverMenuItem[] = [
    {
      icon: KirokuIcons.Camera,
      text: translate('sessionPhotos.takePhoto'),
      onSelected: opensOnTap ? undefined : onTakePhoto,
    },
    {
      icon: KirokuIcons.AddImage,
      text: translate('sessionPhotos.chooseFromLibrary'),
      onSelected: opensOnTap ? undefined : onChooseFromLibrary,
    },
  ];

  const onItemSelected = (item: PopoverMenuItem, index: number) => {
    onClose();
    if (opensOnTap) {
      actions[index]?.();
    }
  };

  return (
    <PopoverMenu
      isVisible={isVisible}
      onClose={onClose}
      onItemSelected={onItemSelected}
      menuItems={menuItems}
      anchorPosition={MENU_POSITION}
      anchorRef={anchorRef}
    />
  );
}

PhotoSourceMenu.displayName = 'PhotoSourceMenu';

export default PhotoSourceMenu;
