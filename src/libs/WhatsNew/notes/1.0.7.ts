import type {ReleaseNotes} from '@libs/WhatsNew/types';

// The App Store's line about the Apple Watch isn't here. It's over the limit for
// a line, and these notes are also Android's and the web's.
const notes: ReleaseNotes = {
  version: '1.0.7',
  date: '2027-01-01',
  opens: false,
  headline: {
    en: "Tap a photo from a night out together, and swipe through everyone's.",
    cs: 'Klepněte na fotografii ze společného večera a projděte si i ty od ostatních.',
  },
  items: [
    {
      icon: 'profile',
      text: {
        en: 'Each photo says whose it is',
        cs: 'U každé fotografie vidíte, čí je',
      },
    },
    {
      icon: 'stopwatch',
      text: {
        en: 'Fill in your session the next day, and it no longer shows 0 minutes beside the others',
        cs: 'Relace doplněná až druhý den už vedle ostatních neukazuje 0 minut',
      },
    },
    {
      icon: 'delete',
      text: {
        en: 'A drink you remove right before closing Kiroku disappears for the others too',
        cs: 'Drink, který odeberete těsně před zavřením Kiroku, zmizí i ostatním',
      },
    },
  ],
};

export default notes;
