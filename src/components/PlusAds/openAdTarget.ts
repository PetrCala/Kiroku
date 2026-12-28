import Navigation from '@libs/Navigation/Navigation';
import type {PlusAdId} from '@libs/Plus/plan';
import type PlusPageSource from '@libs/PlusPageSource';
import ROUTES from '@src/ROUTES';

/**
 * Where the button of a card leads: to the plan, except for "Try one on", which
 * goes to where the palettes are tried on. The plan is offered there, once
 * somebody has seen their calendar in one.
 */
function openAdTarget(
  id: PlusAdId,
  source: Extract<PlusPageSource, 'home_card' | 'feed_card'>,
): void {
  Navigation.navigate(
    id === 'spritz'
      ? ROUTES.SETTINGS_COLOR_PALETTE
      : ROUTES.SETTINGS_PLUS.getRoute(source),
  );
}

export default openAdTarget;
