import React from 'react';
import type {RefObject} from 'react';
import type {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import useLocalize from '@hooks/useLocalize';
import CONST from '@src/CONST';
import type {AnchorPosition} from '@src/styles';

type PhotoSourceMenuProps = {
  isVisible: boolean;
  onClose: () => void;

  /** Where the menu hangs on a wide screen, and the view it hangs under. */
  anchorPosition: AnchorPosition;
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
  anchorPosition,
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
      anchorPosition={anchorPosition}
      anchorAlignment={{
        horizontal: CONST.MODAL.ANCHOR_ORIGIN_HORIZONTAL.LEFT,
        vertical: CONST.MODAL.ANCHOR_ORIGIN_VERTICAL.TOP,
      }}
      anchorRef={anchorRef}
    />
  );
}

PhotoSourceMenu.displayName = 'PhotoSourceMenu';

export default PhotoSourceMenu;
