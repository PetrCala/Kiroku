/**
 * What the system lets the app know about where the device is:
 * - `precise`: a normal position.
 * - `approximate`: only the area, kilometres wide. The user chose that in the
 *   system's prompt or settings.
 * - `none`: nothing, or nobody has been asked yet.
 * - `unknown`: the browser won't say. Only asking for the position would tell,
 *   and that may show a prompt. Never on native.
 */
type LocationAccess = 'precise' | 'approximate' | 'none' | 'unknown';

/** Read it, without ever showing a prompt. Never rejects. */
type GetLocationAccess = () => Promise<LocationAccess>;

export type {GetLocationAccess, LocationAccess};
