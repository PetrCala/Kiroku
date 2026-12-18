import type {ValueOf} from 'type-fest';
import type Form from './Form';

const INPUT_IDS = {
  CAPTION: 'caption',
} as const;

type InputID = ValueOf<typeof INPUT_IDS>;

type SessionCaptionForm = Form<
  InputID,
  {
    /** What friends read on the session's card */
    [INPUT_IDS.CAPTION]: string;
  }
>;

export type {SessionCaptionForm};
export default INPUT_IDS;
