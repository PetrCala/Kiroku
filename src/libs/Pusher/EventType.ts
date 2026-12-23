/**
 * See https://github.com/Expensify/Web-Expensify/tree/main/lib/Push/Event for the various
 * types of Pusher events sent by our API.
 */
export default {
  ONYX_API_UPDATE: 'onyxApiUpdate',
  MULTIPLE_EVENTS: 'multipleEvents',
  MULTIPLE_EVENT_TYPE: {
    ONYX_API_UPDATE: 'onyxApiUpdate',
  },
} as const;
