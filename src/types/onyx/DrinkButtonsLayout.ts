import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';

/** How the drink buttons of one-tap logging are laid out (docs/one-tap-logging.md). */
type DrinkButtonsLayout = ValueOf<typeof CONST.SESSION.DRINK_BUTTONS_LAYOUTS>;

export default DrinkButtonsLayout;
