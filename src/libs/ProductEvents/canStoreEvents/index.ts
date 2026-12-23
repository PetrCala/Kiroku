/**
 * Whether events that haven't been sent may be stored for the next run. Not on
 * web: every open tab shares one storage and has a buffer of its own, so one
 * would overwrite what another stored, or send what another is still sending.
 */
const canStoreEvents = false;

export default canStoreEvents;
