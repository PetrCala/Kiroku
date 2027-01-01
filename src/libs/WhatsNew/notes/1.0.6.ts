import type {ReleaseNotes} from '@libs/WhatsNew/types';

const notes: ReleaseNotes = {
  version: '1.0.6',
  date: '2026-12-29',
  opens: false,
  picture: 'joinedNight',
  headline: {
    en: "Join your sessions when you're out together, and the night shows up on Home as one.",
    cs: 'Když jste venku spolu, propojte si relace a celý večer najdete na domovské obrazovce pohromadě.',
  },
  items: [
    {
      icon: 'qrCode',
      text: {
        en: 'Show your friends your code or send them an invite. They need this version too',
        cs: 'Ukažte přátelům svůj kód nebo jim pošlete pozvánku. I oni potřebují tuhle verzi',
      },
    },
    {
      icon: 'profile',
      text: {
        en: 'Everyone keeps their own session, drinks and photos included',
        cs: 'Každému zůstane vlastní relace, i s drinky a fotkami',
      },
    },
    {
      icon: 'beer',
      text: {
        en: "Log a round, and everyone who's out with you gets the drink",
        cs: 'Přidejte rundu a drink dostane každý, kdo je venku s vámi',
      },
    },
    {
      icon: 'users',
      text: {
        en: "Open the Everyone tab to see who's with you and what they're having",
        cs: 'Na kartě Všichni vidíte, kdo je s vámi a co si dává',
      },
    },
    {
      icon: 'addUser',
      text: {
        en: "Didn't join during the night? You can still invite the others when it's over",
        cs: 'Zapomněli jste se během večera propojit? Ostatní můžete pozvat i potom',
      },
    },
    {
      icon: 'camera',
      text: {
        en: 'Move and zoom your profile photo until it fits the circle. New ones are sharper too',
        cs: 'Profilový obrázek si posunete a přiblížíte, aby v kroužku dobře seděl. Nové obrázky jsou navíc ostřejší',
      },
    },
    {
      icon: 'calendar',
      text: {
        en: 'Tap Home again to get back to the newest sessions',
        cs: 'Dalším klepnutím na Domů se vrátíte k nejnovějším relacím',
      },
    },
    {
      icon: 'stopwatch',
      text: {
        en: 'A session you end on one phone no longer keeps running on the other',
        cs: 'Relace ukončená na jednom telefonu už nezůstane běžet na druhém',
      },
    },
  ],
};

export default notes;
