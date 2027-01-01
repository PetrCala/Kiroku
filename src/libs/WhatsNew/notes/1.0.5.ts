import type {ReleaseNotes} from '@libs/WhatsNew/types';

const notes: ReleaseNotes = {
  version: '1.0.5',
  date: '2026-12-28',
  opens: false,
  headline: {
    en: "Home now shows the night. Your friends' sessions and yours sit right under the calendar, with photos and captions.",
    cs: 'Na domovské obrazovce teď uvidíte, jak se kdo bavil. Relace vašich přátel i ty vaše najdete hned pod kalendářem, i s fotkami a popiskem.',
  },
  items: [
    {
      icon: 'eye',
      text: {
        en: 'The first time, you pick whether friends see your new sessions. Your notes always stay with you',
        cs: 'Napoprvé si vyberete, jestli vaše nové relace uvidí přátelé. Poznámky zůstanou vždy jen vám',
      },
    },
    {
      icon: 'beer',
      text: {
        en: 'Logging has a new screen: turn the wheel to your drink and tap Add',
        cs: 'Drinky přidáte na nové obrazovce: natočte kolečko na svůj drink a klepněte na Přidat',
      },
    },
    {
      icon: 'wine',
      text: {
        en: "Set the size and strength of what you're really drinking",
        cs: 'Nastavte si velikost a sílu toho, co opravdu pijete',
      },
    },
    {
      icon: 'edit',
      text: {
        en: 'Tap a drink to change it, or swipe it away and take that back if you slipped',
        cs: 'Klepnutím drink upravíte, přejetím ho odeberete a omyl hned vrátíte',
      },
    },
    {
      icon: 'search',
      text: {
        en: 'Give a session a name and a caption, and find it again later: tap a day in the calendar and search',
        cs: 'Relaci můžete dát název a popisek a později ji zase najít: klepněte na den v kalendáři a hledejte',
      },
    },
    {
      icon: 'users',
      text: {
        en: 'On the Friends tab, whoever is drinking now is at the top',
        cs: 'V záložce Přátelé je nahoře ten, kdo právě pije',
      },
    },
    {
      icon: 'offlineCloud',
      text: {
        en: "Drinks that haven't been sent yet are still there after a crash or a restart",
        cs: 'Neodeslané drinky v aplikaci zůstanou i po pádu nebo restartu',
      },
    },
    {
      icon: 'info',
      text: {
        en: "When a change can't be saved, the app tells you",
        cs: 'Když se změnu nepodaří uložit, aplikace vám to řekne',
      },
    },
  ],
};

export default notes;
