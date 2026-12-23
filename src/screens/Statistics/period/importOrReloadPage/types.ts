type ImportOptions = {
  /** Someone asked for another try, so the page may be reloaded once more. */
  isAskedFor: boolean;

  /** Aborted when the screen is left. The page is never reloaded after that. */
  signal: AbortSignal;
};

/**
 * Loads a part of the app's code. On the web a page that was open before a
 * release asks for files that are gone, so there a failure reloads the page.
 */
type ImportOrReloadPage = <T>(
  load: () => Promise<T>,
  options: ImportOptions,
) => Promise<T>;

export type {ImportOptions};
export default ImportOrReloadPage;
