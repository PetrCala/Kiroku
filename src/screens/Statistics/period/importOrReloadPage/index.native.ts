import type ImportOrReloadPage from './types';

/** The code is all in the app here, so there's nothing that a release takes away. */
const importOrReloadPage: ImportOrReloadPage = load => load();

export default importOrReloadPage;
