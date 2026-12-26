/** Params for `POST /v1/privacy/suggestions`. */
type SetHideFromSuggestionsParams = {
  /** Whether friends of friends stop getting the user suggested. */
  hidden: boolean;
};

export default SetHideFromSuggestionsParams;
