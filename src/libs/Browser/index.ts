import type {
  GetBrowser,
  IsAutomated,
  IsMobile,
  IsMobileChrome,
  IsMobileSafari,
  IsMobileWebKit,
  IsSafari,
} from './types';

const getBrowser: GetBrowser = () => '';

const isMobile: IsMobile = () => false;

const isMobileSafari: IsMobileSafari = () => false;

const isMobileChrome: IsMobileChrome = () => false;

const isMobileWebKit: IsMobileWebKit = () => false;

const isSafari: IsSafari = () => false;

const isAutomated: IsAutomated = () => false;

export {
  getBrowser,
  isMobile,
  isMobileSafari,
  isMobileWebKit,
  isSafari,
  isMobileChrome,
  isAutomated,
};
