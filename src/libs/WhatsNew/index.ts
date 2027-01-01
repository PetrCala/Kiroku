/**
 * The release notes inside the app and which of them open by themselves
 * (docs/whats-new.md). When the screen gets its chance is for the caller, and so
 * is the `WHATS_NEW` flag.
 */
import semver from 'semver';
import type {FeatureFlag} from '@libs/FeatureFlags';
import getLocalizedText from '@libs/getLocalizedText';
import {cleanSemver} from '@libs/Validation';
import CONST from '@src/CONST';
import RELEASE_NOTES from './notes';
import type {
  LocalizedText,
  ReleaseNotes,
  ReleaseNotesItem,
  WhatsNewPicture,
} from './types';

/** What `useFeatureFlagResolver` returns. */
type IsFlagOn = (flag: FeatureFlag) => boolean;

type NotesToOpenParams = {
  /** The newest version whose screen this account has seen */
  seenVersion: string | undefined;

  /** With or without a build number */
  appVersion: string;

  isFlagOn: IsFlagOn;

  notes?: readonly ReleaseNotes[];
};

/**
 * A version to compare, or null where there is none. The build number has to go:
 * semver reads "1.0.8-3" as a prerelease, older than the "1.0.8" it's a build of.
 */
function parseVersion(version: string | undefined): string | null {
  return semver.valid(cleanSemver(version ?? ''));
}

/**
 * The notes whose screen should open, or undefined (docs/whats-new.md, 2): the
 * newest ones of a big release that this build has reached, the account hasn't
 * seen, and whose main feature is on.
 *
 * Notes older than `FIRST_VERSION` never open. So an account with no
 * `seenVersion`, which is one from before this feature, starts with that version.
 */
function getNotesToOpen({
  seenVersion,
  appVersion,
  isFlagOn,
  notes = RELEASE_NOTES,
}: NotesToOpenParams): ReleaseNotes | undefined {
  const current = parseVersion(appVersion);
  const seen = parseVersion(seenVersion);
  if (!current) {
    return undefined;
  }
  return notes
    .filter(
      ({version, opens, flag}) =>
        opens &&
        semver.gte(version, CONST.WHATS_NEW.FIRST_VERSION) &&
        semver.lte(version, current) &&
        (!seen || semver.gt(version, seen)) &&
        (!flag || isFlagOn(flag)),
    )
    .sort((a, b) => semver.rcompare(a.version, b.version))
    .at(0);
}

/** The lines whose feature is on, in order. */
function getVisibleItems(
  notes: ReleaseNotes,
  isFlagOn: IsFlagOn,
): ReleaseNotesItem[] {
  return notes.items.filter(({flag}) => !flag || isFlagOn(flag));
}

export {getLocalizedText, getNotesToOpen, getVisibleItems, RELEASE_NOTES};
export type {
  IsFlagOn,
  LocalizedText,
  ReleaseNotes,
  ReleaseNotesItem,
  WhatsNewPicture,
};
