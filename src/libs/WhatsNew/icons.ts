import BeerCropped from '@assets/images/beer-cropped.svg';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type IconAsset from '@src/types/utils/IconAsset';

/** The icons a line of the release notes can have. */
const WHATS_NEW_ICONS = {
  addUser: KirokuIcons.AddUser,
  // The app's beer without the empty edges of its box. With them it comes out a
  // third smaller than the icons above and below it.
  beer: BeerCropped,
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
