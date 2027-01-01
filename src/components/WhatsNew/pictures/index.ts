import type {ComponentType} from 'react';
import type {WhatsNewPicture} from '@libs/WhatsNew';
import JoinedNightPicture from './JoinedNightPicture';

/**
 * What's drawn for each name the notes can ask for (docs/whats-new.md, 8.2), 343
 * wide. `WhatsNewPictureFrame` makes it small and puts it out of reach.
 */
const WHATS_NEW_PICTURES: Record<WhatsNewPicture, ComponentType> = {
  joinedNight: JoinedNightPicture,
};

export default WHATS_NEW_PICTURES;
