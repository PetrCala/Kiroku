# Czech (cs_cz) translation guide

> Locale: `cs_cz` · Language: Czech · Source of truth: `src/languages/en.ts`
>
> This is the authoritative context for every Czech translation in Kiroku. The
> `translate` skill and the CI translation reviewer both read this file. When a
> term, tone, or convention here conflicts with an existing string in
> `cs_cz.ts`, **this guide wins** — the string is the bug, not the guide.

## How to use this file

- **Adding/changing Czech strings?** Match the glossary, register, and
  conventions below. Do not invent a new word for a term that already has a
  canonical translation.
- **Found a term not covered here?** Pick the most consistent option, then add
  it to the glossary so the next translation matches.
- **Disagree with a decision?** Change it here first (and note it under
  "Decisions"), then run the `translate` skill in `audit` mode to propagate.

## Decisions (confirm with the product owner)

These are contested choices where the existing `cs_cz.ts` was inconsistent. The
listed default is what the glossary enforces today; change the default here if
the product voice should differ.

| Topic                              | Default                                                          | Alternative           | Notes                                                                                                                                                                                                                                                   |
| ---------------------------------- | ---------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Word for "drink" (the beverage)    | **drink / drinky**                                               | nápoj / nápoje        | Product voice prefers the loanword `drink`. Declines as a hard masc. inanimate: gen sg `drinku`, nom/acc pl `drinky`, gen pl `drinků`, dat pl `drinkům`, loc pl `drincích`. Do **not** use `nápoj`.                                                     |
| Register (how we address the user) | **vykání** (formal 2nd-person plural); tykání only in punchlines | tykání everywhere     | Headlines, slogans, jokes, and toasts may use tykání ("Pozvi vývojáře na pivko", "Teď si běž dát jedno ty!"). Anything explanatory or instructional stays vykání, even on the same screen. The old tykání in `statistics.*` was drift, not a punchline. |
| "Kiroku Supporter" tier name       | **keep English** ("Kiroku Supporter")                            | "podporovatel Kiroku" | The tier is a brand/product name; the role/verb ("podpořit", "podporovatel") stays translated.                                                                                                                                                          |

## Register & tone

- **Address the user with vykání**, the formal 2nd-person plural ("máte",
  "chcete", "jste si jisti?"). This covers all utility copy, including
  statistics.
- **Punchlines may use tykání.** A playful headline, joke, or toast (see
  `contributingGuides/COPY_VOICE.md`) can switch to tykání, like a slogan
  would: "Pozvi vývojáře na pivko". The explanatory line right under it stays
  vykání: "…nás můžete pozvat na pivko."
- **Store captions always use tykání** (the screenshots and the Play banner), and
  may say "zapisovat" for "log": "Zapisuj si drinky spolu s přáteli".
- **Adapt playful lines, don't translate them.** Use Czech idioms ("pozvat na
  pivo") and colloquial diminutives ("pivko") where the English is playful. A
  pun that only works in Czech ("Dýško koutek") beats a literal rendering.
- **Buttons / short actions** use the bare imperative verb: `Uložit`, `Zrušit`,
  `Potvrdit`, `Pokračovat`, `Smazat`.
- **Full-sentence CTAs and links** use polite plural imperative: `Přihlaste se
zde`, `Přidejte si je zde`, `Zkuste hledat zde`.
- Tone is friendly but not flippant. Avoid archaic interjections ("Ejhle…");
  prefer a consistent casual "Ups" for error/oops copy.
- **Don't mirror an English shape the language wouldn't use.** Translate what
  the line does, not how it is built. A verbless English headline ("Photos on
  your sessions, and a session page worth opening") becomes a proper sentence
  here, not a local fragment; a colon followed by three items becomes whatever
  this language does instead. Copying the English construction faithfully is how
  an English tell gets imported into a locale that has no reason to carry it.
  See "Shapes we don't write" in `contributingGuides/COPY_VOICE.md`.
- **Past-tense gender agreement**: when the subject is the user and gender is
  unknown, use the slashed form: `pil/a`, `zaměřil/a`. Use this consistently.

## Glossary (canonical terms)

| English                          | Czech (canonical)                                                                   | Do NOT use                 |
| -------------------------------- | ----------------------------------------------------------------------------------- | -------------------------- |
| session                          | **relace**                                                                          | sezení                     |
| drinking session                 | **alkoholová relace**                                                               | relace pití                |
| live (session)                   | **živá** (relace)                                                                   |                            |
| edit / past (session)            | **zpětná** (relace)                                                                 |                            |
| end (a live session)             | **ukončit** (relaci)                                                                | dokončit, zastavit, uložit |
| unit / units                     | **jednotka / jednotky / jednotek**                                                  |                            |
| drink / drinks (beverage)        | **drink / drinky** (gen sg drinku, gen pl drinků)                                   | nápoj / nápoje             |
| beer                             | **pivo**                                                                            |                            |
| small beer                       | **malé pivo**                                                                       |                            |
| wine                             | **víno**                                                                            |                            |
| weak shot                        | **malý panák**                                                                      |                            |
| strong shot                      | **velký panák**                                                                     |                            |
| cocktail                         | **koktejl**                                                                         |                            |
| other (drink type)               | **ostatní**                                                                         |                            |
| statistics / stats               | **statistiky**                                                                      |                            |
| calendar                         | **kalendář**                                                                        |                            |
| profile                          | **profil**                                                                          |                            |
| profile picture / photo          | **profilový obrázek** (acc. "vybrat profilový obrázek")                             | profilová fotografie       |
| session photo                    | **fotografie** (acc. sg "fotografii", gen pl "fotografií")                          | fotka, snímek              |
| take photo (action)              | **vyfotit**                                                                         | pořídit snímek             |
| photo library                    | **galerie** ("vybrat z galerie")                                                    | knihovna                   |
| upload (a photo)                 | **nahrát / nahrávat**                                                               | uploadovat                 |
| friend / friends                 | **přítel / přátelé**                                                                |                            |
| friend request                   | **žádost o přátelství** (short: "žádost")                                           |                            |
| notification / notifications     | **oznámení** (neuter, same in sg and pl)                                            | notifikace, upozornění     |
| push notifications               | **push oznámení**                                                                   | push notifikace            |
| supporter (role)                 | **podporovatel**                                                                    |                            |
| badge / badges                   | **odznaky**                                                                         |                            |
| last session (friend row)        | **poslední relace**                                                                 | bez pití, střízlivý        |
| alcohol-free day(s)              | **dny bez alkoholu**                                                                |                            |
| day(s) with drinks               | **dny s alkoholem**                                                                 | dny pití                   |
| quiet day(s)                     | **klidné dny**                                                                      |                            |
| blackout                         | **Blackout** (loanword)                                                             | výpadek paměti             |
| streak (alcohol-free)            | **série** (dnů bez alkoholu)                                                        |                            |
| running total                    | **průběžný součet**                                                                 | kumulativní součet         |
| session intensity: light         | **mírná** (relace)                                                                  | lehká                      |
| session intensity: moderate      | **střední** (relace)                                                                |                            |
| session intensity: heavy         | **náročná** (relace)                                                                | silná, těžká               |
| private (status / profile)       | **Soukromé / Soukromý** (agree w/ noun gender)                                      | Skryté                     |
| report (verb)                    | **nahlásit**                                                                        |                            |
| report (noun)                    | **hlášení**                                                                         |                            |
| inappropriate                    | **nevhodné / nevhodný / nevhodná**                                                  |                            |
| harassment                       | **obtěžování**                                                                      |                            |
| bullying                         | **šikana**                                                                          |                            |
| moderation team                  | **moderátorský tým**                                                                |                            |
| tip jar                          | **dýško koutek** (pun on disko; only koutek declines)                               | kasička, sklenice na dýška |
| tip (money, noun)                | **příspěvek**                                                                       | dýško, spropitné           |
| log (a session or a drink)       | **zaznamenat** ("zaznamenaných relací")                                             | zapsat, uložit do deníku   |
| alcohol adventures (tagline)     | **alkoholová dobrodružství** ("Mějte přehled o svých alkoholových dobrodružstvích") | alkoholové zážitky         |
| share your drinks with friends   | **sdílet s přáteli** ("Zapisujte své drinky a sdílejte je s přáteli")               |                            |
| invite link (friend)             | **odkaz pro přidání do přátel** (short: "odkaz")                                    | pozvánkový odkaz           |
| join (a shared session)          | **připojit se** (k relaci)                                                          | přidat se, vstoupit        |
| host (of a shared session)       | **hostinský**, an adjective pun on hostitel ("Hostinský: Petr", "s hostinským")     | hostitel, pořadatel, admin |
| leave (a shared session)         | **opustit** (relaci)                                                                | odejít z, ukončit          |
| remove (a person)                | **odebrat** (z relace)                                                              | vyloučit, vyhodit          |
| invite (to a session)            | **pozvánka do relace** ("Petr vás zve do relace")                                   | pozvání, výzva             |
| claim (a drink)                  | **vzít si** ("Vzít si (2)", "Tenhle drink už má Sam")                               | nárokovat, převzít         |
| unclaimed (drink)                | **nerozebraný** ("Nerozebrané drinky", "K rozebrání: 2"; in a round "volné: 2")     | nevyzvednutý               |
| nearby friends (the feature)     | **přátelé poblíž** (its state is "zapnuto", never "zapnutí")                        | blízcí přátelé, okolí      |
| match with (a nearby friend)     | **spojit** ("s kým vás může Kiroku spojit")                                         | párovat, matchnout         |
| QR code                          | **QR kód**                                                                          |                            |
| reset (an invite link)           | **vytvořit nový odkaz**                                                             | resetovat, obnovit         |
| crew (a group of friends)        | **parta** (plural only after a number; the forms are in `GROUP_NOUN` in `cs_cz.ts`) | party (pl), skupina, tým   |
| leave (a crew)                   | **opustit** (partu)                                                                 | odejít z, vystoupit        |
| owner (of a crew)                | **vlastník**                                                                        | majitel, zakladatel        |
| admin (of a crew)                | **správce**                                                                         | admin, administrátor       |
| bring the crew in (to a session) | **přizvat** (partu)                                                                 | přivést                    |
| compare (my month)               | **srovnávat / srovnat** ("Srovnat můj měsíc")                                       | porovnat, soutěžit         |
| take back (an invite)            | **zrušit** (pozvánku)                                                               | vzít zpět, stáhnout        |
| timeline (of a session)          | **časová osa**                                                                      | historie, průběh           |
| entry (one logged drink)         | **drink** (the row itself: "Odebrat drink")                                         | záznam, položka            |
| serving (volume + ABV)           | **porce**                                                                           | dávka, množství            |
| typed before (a serving)         | **dříve zadané**                                                                    |                            |
| custom (serving)                 | **vlastní** ("Vlastní porce")                                                       | jiná, ostatní              |
| undo (a just-added drink)        | **vrátit**                                                                          | zrušit, vzít zpět          |
| same as your last (drink)        | **totéž co minule** (no gender to agree with the drink's)                           | stejný jako poslední       |
| getting started (onboarding)     | **začínáme** (the header of the first-run steps)                                    | onboarding                 |
| your usual (drink)               | **jako obvykle**                                                                    | váš obvyklý                |
| your usual drinks (the pick)     | **co obvykle pijete** (question or title)                                           | vaše obvyklé drinky        |
| add a past night                 | **přidat večer zpětně**                                                             | přidat minulý večer        |
| remove (a logged drink)          | **odebrat** ("Odebrat drink", "Odebráno: pivo")                                     | smazat, odstranit          |
| source: watch                    | **hodinky**                                                                         |                            |
| source: Live Activity            | **uzamčená obrazovka**                                                              | živá aktivita              |
| source: web                      | **Web** (identical to English; see do-not-translate)                                |                            |
| ad                               | **reklama**                                                                         | inzerát                    |
| our own ad                       | **naše vlastní reklama**                                                            |                            |
| coin (Kiroku Plus)               | **mince** ("mince u jména")                                                         | odznak, token              |
| palette (calendar colors)        | **paleta**                                                                          | barevné schéma             |
| subscription (Kiroku Plus)       | **předplatné** (named, not left out: "Předplatné se obnovuje…")                     | odběr, členství            |
| change (the palette worn)        | **změnit** (paletu)                                                                 | vzít si, obléknout         |
| tab (at a bar)                   | **lístek** ("na lístek", "na lístku")                                               | účet, účtenka              |
| recap (of the night before)      | **rekapitulace** (a finished one: "souhrn")                                         | shrnutí, přehled           |
| about (a rough time)             | **asi v / asi ve** ("asi ve 22:00")                                                 | kolem, zhruba              |
| take back (an added drink)       | **odebrat**, like a logged one                                                      | vzít zpět, vrátit          |
| morning (part of day)            | **ráno**                                                                            |                            |
| lunchtime (part of day)          | **poledne**                                                                         | oběd                       |
| afternoon (part of day)          | **odpoledne**                                                                       |                            |
| evening (part of day)            | **večer**                                                                           |                            |
| night (part of day)              | **noc**                                                                             |                            |
| iOS Settings app                 | **Nastavení** (Apple's own name)                                                    |                            |
| iOS: Face ID & Passcode          | **Face ID a kód** (Apple's own name)                                                | Face ID a heslo            |
| iOS: Live Activities (setting)   | **Živé aktivity** (Apple's own name, only when pointing at the Settings entry)      |                            |

`Kiroku Plus` and `Plus` take no ending in Czech ("s Kiroku Plus", "bez Plus"),
and what agrees with them is neuter ("Plus skončilo"). The names of the
palettes stay as they are too, so a sentence is built to have them in the
nominative ("Merlot ti sluší.").

The parts of the day exist for the default session name
(`drinkingSession.defaultName`), which pairs them with a weekday adjective:
"Páteční večer", "Sobotní poledne". They name a time, never an occasion, so
"poledne" and not "oběd": the app knows the hour a session started at, not
whether anyone ate. A session with no time of day is named after the weekday
noun alone ("Pátek").

A crew is **parta**, and its plural appears on screen only after a number, where
it can't be misread ("Až 20 vlastních part"). "Party" is correct Czech for more
than one of them, but on a phone it reads as the English word. The section on the
Friends tab uses the singular as a collective ("Parta · 2"), and other texts are
worded so that they need no plural. The genitive singular looks
the same ("Nastavení party", "Pozvat lidi do party") and is fine, because the
preposition or the noun before it says which one it is. No string spells the noun
out: every form comes from `GROUP_NOUN` at the top of `cs_cz.ts`. A crew's own
name is never declined, so it stands after a colon or in the nominative
("Opustit: Pivaři?").

Share-sheet text the user sends to a friend (`inviteCode.shareMessage`,
`groups.invite.shareMessage`) is written in the user's voice to that friend, so
it uses tykání ("Přidej si mě").
Everything addressed to the user stays vykání.

## Do-not-translate (keep verbatim)

`Kiroku`, `Kiroku Supporter` (tier name), `Kiroku Plus`, `Plus`, the palette
names (`Spritz`, `Absinthe`, `Merlot`, `Aviation`, `Espresso Martini`, `Happy
Hour`), `OK`, `N/A`, `Google`, `Apple`,
`App Store`, `Google Play`, `TestFlight`, `Discord`, `QR`, `Menu`, `Web` (as
the entry-source label), version prefix `v`, and any dev-only / test-tools
strings that reference English menu paths or feature-flag names.

## Capitalization

- Czech uses **sentence case**, not English Title Case. Convert headings and
  button labels: `Friend List` → `Seznam přátel`, `Session Summary` →
  `Souhrn relace`.
- Never capitalize a noun mid-phrase to mirror English (`Alkoholová Relace` is
  wrong; use `Alkoholová relace`).

## Pluralization & grammar

Czech has **three** plural forms (1 / 2–4 / 5+), but the shared `Str.pluralize`
helper only takes two arguments (singular + one plural).

- **Existing strings:** they pass the genitive-plural (5+) form as the second
  argument. This is correct for 1 and 5+, and accepted-as-imperfect for 2–4
  (e.g. "2 jednotek" instead of "2 jednotky").

  ```ts
  monthTotalUnits: ({unitCount}: UnitCountParams) =>
    `${unitCount} ${Str.pluralize('jednotka', 'jednotek', unitCount)}`,
  ```

- **New strings:** use `pluralizeCzech(one, few, many, count)` from
  `@libs/pluralizeCzech`, which knows all three forms and the one a fraction
  takes ("14,5 jednotky"). Don't hand-roll per-string `count % …` logic.

## Formatting conventions

- **Percent sign**: Czech puts a space before `%` — `75 %`, `(${share} %)`
  (English has none). Apply the space.
- **Time**: prefer 24-hour. Avoid introducing new "AM"/"PM" copy.
- **Dates**: the app currently uses ISO `YYYY-MM-DD` (`common.dateFormat`),
  shared across locales — leave as-is unless the product asks for Czech
  `D. M. YYYY`.
- **Ellipsis**: use the single `…` character, not three dots.
- **Em-dashes (`—`)**: avoid them in running copy; they read as artificial in
  prose. Split into two sentences, or use a comma or parentheses instead. The
  English source is kept dash-free, so translations should be too.

## Known inconsistencies to fix (audit backlog)

The previous backlog (term drift to "sezení"/"relace pití"/"nápoj", tykání in
`statistics.*`, the `profileScreen` Title-case +
"Zkomzumovaných" typo, and the four missing keys) was cleared in the
`cs_cz.ts` audit. The "drink" beverage term was later flipped from `nápoj` back
to the loanword `drink` per the product owner. Nothing outstanding — add new
items here if drift reappears.
