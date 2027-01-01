import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type IconAsset from '@src/types/utils/IconAsset';

/** The icons a line of the release notes can have. */
const WHATS_NEW_ICONS = {
  addUser: KirokuIcons.AddUser,
  beer: KirokuIcons.Beer,
  bell: KirokuIcons.Bell,
  calendar: KirokuIcons.Calendar,
  camera: KirokuIcons.Camera,
  delete: KirokuIcons.Delete,
  edit: KirokuIcons.Edit,
  eye: KirokuIcons.Eye,
  info: KirokuIcons.Info,
  offlineCloud: KirokuIcons.OfflineCloud,
  profile: KirokuIcons.Profile,
  qrCode: KirokuIcons.QrCode,
  search: KirokuIcons.Search,
  star: KirokuIcons.Star,
  statistics: KirokuIcons.Statistics,
  stopwatch: KirokuIcons.Stopwatch,
  users: KirokuIcons.Users,
  wine: KirokuIcons.Wine,
} satisfies Record<string, IconAsset>;

type WhatsNewIcon = keyof typeof WHATS_NEW_ICONS;

export default WHATS_NEW_ICONS;
export type {WhatsNewIcon};
