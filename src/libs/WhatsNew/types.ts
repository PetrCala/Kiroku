import type {FeatureFlag} from '@libs/FeatureFlags';
import type {LocalizedText} from '@libs/getLocalizedText';
import type {WhatsNewIcon} from './icons';

/**
 * The pictures a big release can have at the top of its screen, by name
 * (docs/whats-new.md, 8.2).
 */
type WhatsNewPicture = 'joinedNight';

/** One line of a release's notes. */
type ReleaseNotesItem = {
  icon: WhatsNewIcon;

  /** The line is left out while this feature is off */
  flag?: FeatureFlag;

  /** No full stop at the end */
  text: LocalizedText;
};

/** What changed in one version (docs/whats-new.md, 5.1). */
type ReleaseNotes = {
  /** Without the build number: "1.0.8" */
  version: string;

  /** The day the notes were written for, as "2026-12-29" */
  date: string;

  /** A big release: the screen opens for it */
  opens: boolean;

  /** The feature the release is about. While it's off the screen doesn't open */
  flag?: FeatureFlag;

  picture?: WhatsNewPicture;

  /** One sentence */
  headline: LocalizedText;

  items: ReleaseNotesItem[];
};

export type {LocalizedText, ReleaseNotes, ReleaseNotesItem, WhatsNewPicture};
