import CONST from '@src/CONST';
import type {
  GetBrowser,
  IsAutomated,
  IsMobile,
  IsMobileChrome,
  IsMobileSafari,
  IsMobileWebKit,
  IsSafari,
} from './types';

/**
 * Fetch browser name from UA string
 *
 */
const getBrowser: GetBrowser = () => {
  const {userAgent} = window.navigator;
  const match =
    userAgent.match(/(opera|chrome|safari|firefox|msie|trident(?=\/))/i) ?? [];
  let temp: RegExpMatchArray | null;
  let browserName = '';

  if (/trident/i.test(match[1])) {
    return 'IE';
  }

  if (match[1] && match[1].toLowerCase() === 'chrome') {
    temp = userAgent.match(/\b(OPR)/);
    if (temp !== null) {
      return 'Opera';
    }

    temp = userAgent.match(/\b(Edg)/);
    if (temp !== null) {
      return 'Edge';
    }
  }

  browserName = match[1] ?? navigator.appName;
  return browserName ? browserName.toLowerCase() : CONST.BROWSER.OTHER;
};

/**
 * Whether the platform is a mobile browser.
 * https://developer.mozilla.org/en-US/docs/Web/HTTP/Browser_detection_using_the_user_agent
 *
 */
const isMobile: IsMobile = () =>
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|BB|PlayBook|IEMobile|Windows Phone|Silk|Opera Mini/i.test(
    navigator.userAgent,
  );

/**
 * Checks if requesting user agent is Safari browser on a mobile device
 *
 */
const isMobileSafari: IsMobileSafari = () => {
  const userAgent = navigator.userAgent;
  return (
    /iP(ad|od|hone)/i.test(userAgent) &&
    /WebKit/i.test(userAgent) &&
    !/(CriOS|FxiOS|OPiOS|mercury)/i.test(userAgent)
  );
};

/**
 * Checks if requesting user agent is Chrome browser on a mobile device
 *
 */
const isMobileChrome: IsMobileChrome = () => {
  const userAgent = navigator.userAgent;
  return /Android/i.test(userAgent) && /chrome|chromium|crios/i.test(userAgent);
};

/**
 * Checks if the requesting user agent is a WebKit-based browser on an iOS mobile device.
 */
const isMobileWebKit: IsMobileWebKit = () => {
  const userAgent = navigator.userAgent;
  return /iP(ad|od|hone)/i.test(userAgent) && /WebKit/i.test(userAgent);
};

const isSafari: IsSafari = () => getBrowser() === 'safari' || isMobileSafari();

/**
 * Whether the page is driven by browser automation (Playwright, Selenium, or
 * any WebDriver client), which sets `navigator.webdriver` to true.
 */
const isAutomated: IsAutomated = () => window.navigator.webdriver === true;

export {
  getBrowser,
  isMobile,
  isMobileSafari,
  isMobileWebKit,
  isSafari,
  isMobileChrome,
  isAutomated,
};
