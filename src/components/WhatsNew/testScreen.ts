import type {ReleaseNotes} from '@libs/WhatsNew';

/**
 * The notes whose screen was opened from the test tools (docs/whats-new.md, 5.6),
 * for as long as it's up. Kept here and not in Onyx: it's for this run of the app
 * only, and nothing about it is remembered.
 */
let shownNotes: ReleaseNotes | undefined;

const listeners = new Set<() => void>();

function show(notes: ReleaseNotes | undefined) {
  shownNotes = notes;
  listeners.forEach(listener => listener());
}

function open(notes: ReleaseNotes) {
  show(notes);
}

function close() {
  show(undefined);
}

function getShownNotes(): ReleaseNotes | undefined {
  return shownNotes;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {close, getShownNotes, open, subscribe};
