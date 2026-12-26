import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {EmptyObject} from '@src/types/utils/EmptyObject';
import type * as Parameters from './parameters';

type ApiRequest = ValueOf<typeof CONST.API_REQUEST_TYPE>;

const WRITE_COMMANDS = {
  OPEN_APP: 'OpenApp',
  RECONNECT_APP: 'ReconnectApp',
  UPDATE_DISPLAY_NAME: 'UpdateDisplayName',
  SET_USERNAME: 'SetUsername',
  UPDATE_LEGAL_NAME: 'UpdateLegalName',
  UPDATE_AUTOMATIC_TIMEZONE: 'UpdateAutomaticTimezone',
  UPDATE_SELECTED_TIMEZONE: 'UpdateSelectedTimezone',
  PROVISION_USER: 'ProvisionUser',
  CLOSE_ACCOUNT: 'CloseAccount',
  REGISTER_PUSH_DEVICE: 'RegisterPushDevice',
  UNREGISTER_PUSH_DEVICE: 'UnregisterPushDevice',
  REGISTER_LIVE_ACTIVITY: 'RegisterLiveActivity',
  UNREGISTER_LIVE_ACTIVITY: 'UnregisterLiveActivity',
  SEND_FRIEND_REQUEST: 'SendFriendRequest',
  ACCEPT_FRIEND_REQUEST: 'AcceptFriendRequest',
  DELETE_FRIEND_REQUEST: 'DeleteFriendRequest',
  UNFRIEND: 'Unfriend',
  DISMISS_FRIEND_SUGGESTION: 'DismissFriendSuggestion',
  SNOOZE_FRIEND_SUGGESTIONS: 'SnoozeFriendSuggestions',
  SET_FRIEND_SUGGESTIONS_ENABLED: 'SetFriendSuggestionsEnabled',
  BLOCK_USER: 'BlockUser',
  UNBLOCK_USER: 'UnblockUser',
  REPORT_USER: 'ReportUser',
  UPDATE_SESSION: 'UpdateSession',
  DELETE_SESSION: 'DeleteSession',
  UPDATE_PREFERENCES: 'UpdatePreferences',
  CAPTURE_SESSION_LOCATION: 'CaptureSessionLocation',
  PURGE_SESSION_LOCATIONS: 'PurgeSessionLocations',
  SET_HIDE_FROM_ALL_FRIENDS: 'SetHideFromAllFriends',
  SET_FRIEND_DATA_HIDDEN: 'SetFriendDataHidden',
  SET_HIDE_FROM_SUGGESTIONS: 'SetHideFromSuggestions',
  SUBMIT_FEEDBACK: 'SubmitFeedback',
  REPORT_BUG: 'ReportBug',
  REMOVE_FEEDBACK: 'RemoveFeedback',
  REMOVE_BUG: 'RemoveBug',
  FINALIZE_IMAGE: 'FinalizeImage',
  DELETE_SESSION_PHOTO: 'DeleteSessionPhoto',
  SYNC_USER_STATUS: 'SyncUserStatus',
  ACCEPT_TERMS: 'AcceptTerms',
  COMPLETE_ONBOARDING: 'CompleteOnboarding',
  SET_ONBOARDING_LAST_VISITED_PATH: 'SetOnboardingLastVisitedPath',
  SESSION_OP: 'SessionOp',
  UPDATE_NEARBY_SETTINGS: 'UpdateNearbySettings',
} as const;

type WriteCommand = ValueOf<typeof WRITE_COMMANDS>;

type WriteCommandParameters = {
  [WRITE_COMMANDS.OPEN_APP]: Parameters.OpenAppParams;
  [WRITE_COMMANDS.RECONNECT_APP]: Parameters.ReconnectAppParams;
  [WRITE_COMMANDS.UPDATE_DISPLAY_NAME]: Parameters.UpdateDisplayNameParams;
  [WRITE_COMMANDS.SET_USERNAME]: Parameters.SetUsernameParams;
  [WRITE_COMMANDS.UPDATE_LEGAL_NAME]: Parameters.UpdateLegalNameParams;
  [WRITE_COMMANDS.UPDATE_AUTOMATIC_TIMEZONE]: Parameters.UpdateAutomaticTimezoneParams;
  [WRITE_COMMANDS.UPDATE_SELECTED_TIMEZONE]: Parameters.UpdateSelectedTimezoneParams;
  [WRITE_COMMANDS.PROVISION_USER]: Parameters.ProvisionUserParams;
  [WRITE_COMMANDS.CLOSE_ACCOUNT]: Parameters.CloseAccountParams;
  [WRITE_COMMANDS.REGISTER_PUSH_DEVICE]: Parameters.RegisterPushDeviceParams;
  [WRITE_COMMANDS.UNREGISTER_PUSH_DEVICE]: Parameters.UnregisterPushDeviceParams;
  [WRITE_COMMANDS.REGISTER_LIVE_ACTIVITY]: Parameters.RegisterLiveActivityParams;
  [WRITE_COMMANDS.UNREGISTER_LIVE_ACTIVITY]: Parameters.UnregisterLiveActivityParams;
  [WRITE_COMMANDS.SEND_FRIEND_REQUEST]: Parameters.SendFriendRequestParams;
  [WRITE_COMMANDS.ACCEPT_FRIEND_REQUEST]: Parameters.AcceptFriendRequestParams;
  [WRITE_COMMANDS.DELETE_FRIEND_REQUEST]: Parameters.DeleteFriendRequestParams;
  [WRITE_COMMANDS.UNFRIEND]: Parameters.UnfriendParams;
  [WRITE_COMMANDS.DISMISS_FRIEND_SUGGESTION]: Parameters.DismissFriendSuggestionParams;
  [WRITE_COMMANDS.SNOOZE_FRIEND_SUGGESTIONS]: EmptyObject;
  [WRITE_COMMANDS.SET_FRIEND_SUGGESTIONS_ENABLED]: Parameters.SetFriendSuggestionsEnabledParams;
  [WRITE_COMMANDS.BLOCK_USER]: Parameters.BlockUserParams;
  [WRITE_COMMANDS.UNBLOCK_USER]: Parameters.UnblockUserParams;
  [WRITE_COMMANDS.REPORT_USER]: Parameters.ReportUserParams;
  [WRITE_COMMANDS.UPDATE_SESSION]: Parameters.UpdateSessionParams;
  [WRITE_COMMANDS.DELETE_SESSION]: Parameters.DeleteSessionParams;
  [WRITE_COMMANDS.UPDATE_PREFERENCES]: Parameters.UpdatePreferencesParams;
  [WRITE_COMMANDS.CAPTURE_SESSION_LOCATION]: Parameters.CaptureSessionLocationParams;
  [WRITE_COMMANDS.PURGE_SESSION_LOCATIONS]: EmptyObject;
  [WRITE_COMMANDS.SET_HIDE_FROM_ALL_FRIENDS]: Parameters.SetHideFromAllFriendsParams;
  [WRITE_COMMANDS.SET_FRIEND_DATA_HIDDEN]: Parameters.SetFriendDataHiddenParams;
  [WRITE_COMMANDS.SET_HIDE_FROM_SUGGESTIONS]: Parameters.SetHideFromSuggestionsParams;
  [WRITE_COMMANDS.SUBMIT_FEEDBACK]: Parameters.SubmitFeedbackParams;
  [WRITE_COMMANDS.REPORT_BUG]: Parameters.ReportBugParams;
  [WRITE_COMMANDS.REMOVE_FEEDBACK]: Parameters.RemoveFeedbackParams;
  [WRITE_COMMANDS.REMOVE_BUG]: Parameters.RemoveBugParams;
  [WRITE_COMMANDS.FINALIZE_IMAGE]: Parameters.FinalizeImageParams;
  [WRITE_COMMANDS.DELETE_SESSION_PHOTO]: Parameters.DeleteSessionPhotoParams;
  [WRITE_COMMANDS.SYNC_USER_STATUS]: Parameters.SyncUserStatusParams;
  [WRITE_COMMANDS.ACCEPT_TERMS]: Parameters.AcceptTermsParams;
  [WRITE_COMMANDS.COMPLETE_ONBOARDING]: EmptyObject;
  [WRITE_COMMANDS.SET_ONBOARDING_LAST_VISITED_PATH]: Parameters.SetOnboardingLastVisitedPathParams;
  [WRITE_COMMANDS.SESSION_OP]: Parameters.SessionOpParams;
  [WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS]: Parameters.UpdateNearbySettingsParams;
};

const READ_COMMANDS = {
  OPEN_PUBLIC_PROFILE_PAGE: 'OpenPublicProfilePage',
  SEARCH_USERS: 'SearchUsers',
  OPEN_FRIEND_DRINKING_SESSIONS: 'OpenFriendDrinkingSessions',
  OPEN_SESSIONS_PAGE: 'OpenSessionsPage',
  OPEN_SESSION_FEED: 'OpenSessionFeed',
  OPEN_FRIEND_SESSION: 'OpenFriendSession',
  OPEN_NOTIFICATIONS: 'OpenNotifications',
  OPEN_FRIEND_PREFERENCES: 'OpenFriendPreferences',
  OPEN_FRIEND_STATUS: 'OpenFriendStatus',
  GET_USERS_BATCH: 'GetUsersBatch',
  OPEN_FRIEND_LIST: 'OpenFriendList',
  OPEN_FRIEND_SUGGESTIONS: 'OpenFriendSuggestions',
  GET_IMAGE_UPLOAD_URL: 'GetImageUploadURL',
  GET_SESSION_PHOTOS: 'GetSessionPhotos',
  OPEN_SHARED_SESSION: 'OpenSharedSession',
  OPEN_JOINED_SESSION: 'OpenJoinedSession',
  OPEN_JOINED_ENTRIES: 'OpenJoinedEntries',
  OPEN_GROUP_LIST: 'OpenGroupList',
  OPEN_GROUP: 'OpenGroup',
  OPEN_GROUP_MONTHS: 'OpenGroupMonths',
  OPEN_GROUP_FEED: 'OpenGroupFeed',
} as const;

type ReadCommand = ValueOf<typeof READ_COMMANDS>;

type ReadCommandParameters = {
  [READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE]: Parameters.OpenPublicProfilePageParams;
  [READ_COMMANDS.SEARCH_USERS]: Parameters.SearchUsersParams;
  [READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS]: Parameters.OpenFriendDrinkingSessionsParams;
  [READ_COMMANDS.OPEN_SESSIONS_PAGE]: Parameters.OpenSessionsPageParams;
  [READ_COMMANDS.OPEN_SESSION_FEED]: Parameters.OpenSessionFeedParams;
  [READ_COMMANDS.OPEN_FRIEND_SESSION]: Parameters.OpenFriendSessionParams;
  [READ_COMMANDS.OPEN_NOTIFICATIONS]: Parameters.OpenNotificationsParams;
  [READ_COMMANDS.OPEN_FRIEND_PREFERENCES]: Parameters.OpenFriendPreferencesParams;
  [READ_COMMANDS.OPEN_FRIEND_STATUS]: Parameters.OpenFriendStatusParams;
  [READ_COMMANDS.GET_USERS_BATCH]: Parameters.GetUsersBatchParams;
  [READ_COMMANDS.OPEN_FRIEND_LIST]: Parameters.OpenFriendListParams;
  [READ_COMMANDS.OPEN_FRIEND_SUGGESTIONS]: EmptyObject;
  [READ_COMMANDS.GET_IMAGE_UPLOAD_URL]: Parameters.GetImageUploadURLParams;
  [READ_COMMANDS.GET_SESSION_PHOTOS]: Parameters.GetSessionPhotosParams;
  [READ_COMMANDS.OPEN_SHARED_SESSION]: Parameters.OpenSharedSessionParams;
  [READ_COMMANDS.OPEN_JOINED_SESSION]: Parameters.JoinedSessionParams;
  [READ_COMMANDS.OPEN_JOINED_ENTRIES]: Parameters.JoinedSessionParams;
  [READ_COMMANDS.OPEN_GROUP_LIST]: EmptyObject;
  [READ_COMMANDS.OPEN_GROUP]: Parameters.GroupIDParams;
  [READ_COMMANDS.OPEN_GROUP_MONTHS]: Parameters.GroupIDParams;
  [READ_COMMANDS.OPEN_GROUP_FEED]: Parameters.OpenGroupFeedParams;
};

const SIDE_EFFECT_REQUEST_COMMANDS = {
  GET_MISSING_ONYX_MESSAGES: 'GetMissingOnyxMessages',
  RECONNECT_APP: 'ReconnectApp',
  GET_FEEDBACK_LIST: 'GetFeedbackList',
  GET_BUG_LIST: 'GetBugList',
  GET_MIN_VERSION: 'GetMinVersion',
  GET_INVITE_CODE: 'GetInviteCode',
  RESET_INVITE_CODE: 'ResetInviteCode',
  GET_INVITE_PREVIEW: 'GetInvitePreview',
  REDEEM_INVITE: 'RedeemInvite',
  GET_SHARED_SESSION_PREVIEW: 'GetSharedSessionPreview',
  JOIN_SHARED_SESSION: 'JoinSharedSession',
  GET_SESSION_JOIN_CODE: 'GetSessionJoinCode',
  RESET_SESSION_JOIN_CODE: 'ResetSessionJoinCode',
  INVITE_TO_SHARED_SESSION: 'InviteToSharedSession',
  RESPOND_SHARED_SESSION_INVITE: 'RespondSharedSessionInvite',
  GET_JOINED_SESSION_CODE: 'GetJoinedSessionCode',
  RESET_JOINED_SESSION_CODE: 'ResetJoinedSessionCode',
  INVITE_TO_JOINED_SESSION: 'InviteToJoinedSession',
  CANCEL_JOINED_INVITE: 'CancelJoinedInvite',
  JOIN_JOINED_SESSION: 'JoinJoinedSession',
  RESPOND_JOINED_INVITE: 'RespondJoinedInvite',
  LEAVE_JOINED_SESSION: 'LeaveJoinedSession',
  MARK_NOTIFICATIONS_SEEN: 'MarkNotificationsSeen',
  SEND_NEARBY_PING: 'SendNearbyPing',
  GET_NEARBY_MATCHES: 'GetNearbyMatches',
  DISMISS_NEARBY_MATCH: 'DismissNearbyMatch',
  ASK_NEARBY_FRIEND: 'AskNearbyFriend',
  CLEAR_NEARBY: 'ClearNearby',
  CREATE_GROUP: 'CreateGroup',
  UPDATE_GROUP: 'UpdateGroup',
  DELETE_GROUP: 'DeleteGroup',
  GET_GROUP_CODE: 'GetGroupCode',
  RESET_GROUP_CODE: 'ResetGroupCode',
  INVITE_TO_GROUP: 'InviteToGroup',
  WITHDRAW_GROUP_INVITE: 'WithdrawGroupInvite',
  GET_GROUP_INVITE_PREVIEW: 'GetGroupInvitePreview',
  RESPOND_GROUP_INVITE: 'RespondGroupInvite',
  GET_GROUP_CODE_PREVIEW: 'GetGroupCodePreview',
  GET_GROUP_JOIN_PREVIEW: 'GetGroupJoinPreview',
  JOIN_GROUP: 'JoinGroup',
  LEAVE_GROUP: 'LeaveGroup',
  REMOVE_GROUP_MEMBER: 'RemoveGroupMember',
  SET_GROUP_ROLE: 'SetGroupRole',
  SET_GROUP_COMPARE: 'SetGroupCompare',
  ADD_GROUP_SESSION: 'AddGroupSession',
  GET_GROUP_SESSION_CODE: 'GetGroupSessionCode',
  REPORT_GROUP: 'ReportGroup',
} as const;

type SideEffectRequestCommand = ValueOf<typeof SIDE_EFFECT_REQUEST_COMMANDS>;

type SideEffectRequestCommandParameters = {
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES]: Parameters.GetMissingOnyxMessagesParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP]: Parameters.ReconnectAppParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_FEEDBACK_LIST]: EmptyObject;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_BUG_LIST]: EmptyObject;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_MIN_VERSION]: EmptyObject;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_INVITE_CODE]: EmptyObject;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_INVITE_CODE]: EmptyObject;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_INVITE_PREVIEW]: Parameters.InviteCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.REDEEM_INVITE]: Parameters.InviteCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW]: Parameters.SharedSessionCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION]: Parameters.JoinSharedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE]: Parameters.SessionJoinCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE]: Parameters.SessionJoinCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_SHARED_SESSION]: Parameters.InviteToSharedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE]: Parameters.RespondSharedSessionInviteParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_JOINED_SESSION_CODE]: Parameters.OwnJoinedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_JOINED_SESSION_CODE]: Parameters.OwnJoinedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_JOINED_SESSION]: Parameters.InviteToJoinedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.CANCEL_JOINED_INVITE]: Parameters.CancelJoinedInviteParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_JOINED_SESSION]: Parameters.JoinJoinedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_JOINED_INVITE]: Parameters.RespondJoinedInviteParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_JOINED_SESSION]: Parameters.OwnJoinedSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN]: Parameters.MarkNotificationsSeenParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING]: Parameters.SendNearbyPingParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_NEARBY_MATCHES]: Parameters.NearbyParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH]: Parameters.NearbyFriendParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.ASK_NEARBY_FRIEND]: Parameters.NearbyFriendParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.CLEAR_NEARBY]: Parameters.NearbyParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.CREATE_GROUP]: Parameters.CreateGroupParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.UPDATE_GROUP]: Parameters.UpdateGroupParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.DELETE_GROUP]: Parameters.GroupIDParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE]: Parameters.GroupIDParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_GROUP_CODE]: Parameters.GroupIDParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_GROUP]: Parameters.InviteToGroupParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.WITHDRAW_GROUP_INVITE]: Parameters.GroupPersonParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_INVITE_PREVIEW]: Parameters.GroupIDParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_GROUP_INVITE]: Parameters.RespondGroupInviteParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW]: Parameters.GroupCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_JOIN_PREVIEW]: Parameters.GroupCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_GROUP]: Parameters.GroupCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_GROUP]: Parameters.LeaveGroupParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.REMOVE_GROUP_MEMBER]: Parameters.GroupPersonParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE]: Parameters.SetGroupRoleParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_COMPARE]: Parameters.SetGroupCompareParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.ADD_GROUP_SESSION]: Parameters.AddGroupSessionParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_SESSION_CODE]: Parameters.GroupSessionCodeParams;
  [SIDE_EFFECT_REQUEST_COMMANDS.REPORT_GROUP]: Parameters.ReportGroupParams;
};

type ApiRequestCommandParameters = WriteCommandParameters &
  ReadCommandParameters &
  SideEffectRequestCommandParameters;

export {WRITE_COMMANDS, READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS};

export type {
  ApiRequest,
  ApiRequestCommandParameters,
  WriteCommand,
  ReadCommand,
  SideEffectRequestCommand,
};
