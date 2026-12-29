/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The line of a timed night (docs/session-replay.md, 8.3): where its hours,
 * marks and levels sit, what a screen reader hears, and what it draws from
 * the replay's clock during a play and at rest. How it moves can only be seen
 * on a screen.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import SessionNightSection from '@components/SessionNight';
import getNightLineLabel from '@components/SessionNight/getNightLineLabel';
import {
  getNightMarkerX,
  getNightMarkGrowth,
  getNightTileGrowth,
} from '@components/SessionNight/nightLineFrame';
import {
  getNightLineHours,
  getNightLineLayout,
} from '@components/SessionNight/nightLineLayout';
import SessionNightLine from '@components/SessionNight/SessionNightLine';
import {getLineX} from '@components/MorningRecap/lineLayout';
import {getSessionReplayClock} from '@libs/SessionReplay';
import type {
  SessionReplayDrive,
  SessionReplayTimeline,
} from '@libs/SessionReplay';
import formatNightTime from '@libs/SessionReplay/clockText';
import {getNightReplayTimeline} from '@libs/SessionReplay/night';
import type {SessionNight} from '@libs/SessionReplay/night';
import CONST from '@src/CONST';
import csCz from '@src/languages/cs_cz';
import en from '@src/languages/en';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {
  at,
  numbersOf,
  PUB_QUIZ,
  timedNightOf,
  timedSession,
} from '../utils/timedNights';
import type {TimedDrink} from '../utils/timedNights';

// The worklets' native part can't start in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('expo-image', () => ({Image: () => null}));
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  __esModule: true,
}));
// The real one reaches native haptics through its menu items.
jest.mock('@components/Section', () => {
  const {Text, View} = jest.requireActual<{
    Text: React.ElementType;
    View: React.ElementType;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      children,
    }: {
      title?: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
  };
});
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

const {PLAY_MAX} = CONST.SESSION_REPLAY;
const WIDTH = 300;
const HIDDEN = {includeHiddenElements: true};

const translate = ((key: string, params?: Record<string, unknown>) =>
  params
    ? `${key}:${JSON.stringify(params)}`
    : key) as LocaleContextProps['translate'];
const hourOf = (night: SessionNight) => (ts: number) =>
  formatNightTime(ts, night.timezone);

const PUB_QUIZ_SESSION = timedSession(PUB_QUIZ, {end_time: at('01:10')});
const PUB_QUIZ_NIGHT = timedNightOf(PUB_QUIZ_SESSION);

function timelineOf(night: SessionNight, drinks = PUB_QUIZ_SESSION) {
  const timeline = getNightReplayTimeline(numbersOf(drinks), night);
  if (!timeline?.night) {
    throw new Error('This night should have a timed play.');
  }
  return timeline;
}

type Clock = Reanimated.SharedValue<number>;

/** A play's clock that the test moves by hand. */
function makeClock(start: number): Clock {
  const clock = {
    value: start,
    get: () => clock.value,
    set: (next: number) => {
      clock.value = next;
    },
  };
  return clock as unknown as Clock;
}

function styleOf(testID: string): ViewStyle {
  return StyleSheet.flatten(
    screen.getByTestId(testID, HIDDEN).props.style as ViewStyle,
  );
}

function translateXOf(style: ViewStyle): number | undefined {
  const transforms = (style.transform ?? []) as unknown as Array<
    Record<string, number>
  >;
  return transforms.find(transform => 'translateX' in transform)?.translateX;
}

/** The line at the width of a phone's section, laid out. */
function renderLine(night: SessionNight, replay?: SessionReplayDrive) {
  const view = render(<SessionNightLine night={night} replay={replay} />);
  fireEvent(screen.getByTestId('session-night-line', HIDDEN), 'layout', {
    nativeEvent: {layout: {width: WIDTH, height: 56, x: 0, y: 0}},
  });
  return view;
}

describe('getNightLineHours', () => {
  it('runs from the whole hour before the first drink to the one after the end', () => {
    const {from, to, hours} = getNightLineHours(PUB_QUIZ_NIGHT);

    expect(from).toBe(at('20:00'));
    expect(to).toBe(at('02:00'));
    expect(hours).toHaveLength(7);
  });

  it('ends on the hour when the night does', () => {
    const night = timedNightOf(
      timedSession(
        [
          ['beer', '20:00'],
          ['beer', '21:30'],
        ],
        {end_time: at('22:00')},
      ),
    );
    expect(getNightLineHours(night)).toMatchObject({
      from: at('20:00'),
      to: at('22:00'),
    });
  });

  it('takes whole hours where the session was, half an hour off UTC too', () => {
    const kolkata = timedNightOf(
      timedSession(
        [
          ['beer', '14:35'],
          ['beer', '16:20'],
        ],
        {timezone: 'Asia/Kolkata' as SelectedTimezone},
      ),
    );
    const {from, hours} = getNightLineHours(kolkata);

    expect(from).toBe(at('14:30'));
    expect(hours.map(ts => formatNightTime(ts, kolkata.timezone))).toEqual([
      '20:00',
      '21:00',
      '22:00',
    ]);
  });
});

describe('getNightLineLayout', () => {
  it('puts the hours between the padded ends and names each one when they fit', () => {
    const layout = getNightLineLayout(
      PUB_QUIZ_NIGHT,
      WIDTH,
      hourOf(PUB_QUIZ_NIGHT),
    );
    const {start, end} = layout.axis;

    expect(start).toBe(16);
    expect(end).toBe(WIDTH - 16);
    expect(layout.hours.at(0)?.x).toBe(start);
    expect(layout.hours.at(-1)?.x).toBe(end);
    expect(layout.hours.map(({label}) => label)).toEqual([
      '20:00',
      '21:00',
      '22:00',
      '23:00',
      '00:00',
      '01:00',
      '02:00',
    ]);
  });

  it('names fewer hours on a long night, keeping every tick', () => {
    const long = timedNightOf(
      timedSession(
        [
          ['beer', '18:00'],
          ['beer', '06:00'],
        ],
        {end_time: at('06:30')},
      ),
    );
    const layout = getNightLineLayout(long, WIDTH, hourOf(long));
    const labelled = layout.hours.filter(({label}) => label !== undefined);

    expect(layout.hours).toHaveLength(14);
    expect(labelled.length).toBeLessThan(layout.hours.length);
    expect(labelled.at(0)?.label).toBe('18:00');
    labelled.slice(1).forEach((hour, index) => {
      expect(hour.x - labelled[index].x).toBeGreaterThanOrEqual(5 * 7 + 8);
    });
  });

  it('stands a mark at each group, the count beside one of more drinks', () => {
    const layout = getNightLineLayout(
      PUB_QUIZ_NIGHT,
      WIDTH,
      hourOf(PUB_QUIZ_NIGHT),
    );

    expect(layout.marks).toHaveLength(7);
    layout.marks.forEach((mark, index) => {
      expect(mark.x).toBeCloseTo(
        getLineX(layout.axis, PUB_QUIZ_NIGHT.groups[index].ts),
        9,
      );
    });
    expect(
      layout.marks.map(({drinkKey, countText}) => [drinkKey, countText]),
    ).toEqual([
      ['beer', undefined],
      ['beer', undefined],
      ['beer', undefined],
      ['beer', undefined],
      ['strong_shot', '2'],
      ['cocktail', undefined],
      ['beer', undefined],
    ]);
  });

  it('lets groups too close to draw apart share the mark of the first', () => {
    // 20 minutes apart on a night of twelve hours: a few points.
    const drinks: TimedDrink[] = [
      ['beer', '19:00'],
      ['wine', '19:20'],
      ['beer', '19:40', 2],
      ['beer', '06:00'],
    ];
    const night = timedNightOf(timedSession(drinks));
    const layout = getNightLineLayout(night, WIDTH, hourOf(night));

    expect(night.groups).toHaveLength(4);
    expect(layout.marks).toHaveLength(2);
    expect(layout.marks[0]).toMatchObject({
      firstGroup: 0,
      lastGroup: 2,
      drinkCount: 4,
      countText: '4',
      drinkKey: 'beer',
    });
    expect(layout.marks[0].x).toBeCloseTo(
      getLineX(layout.axis, at('19:00')),
      9,
    );
  });

  it('runs each level from its time to the next, and the last to the end', () => {
    const night = timedNightOf(
      timedSession(
        [
          ['beer', '20:00'],
          ['beer', '20:30', 4],
          ['beer', '21:30'],
          ['beer', '22:00'],
        ],
        {end_time: at('22:30')},
      ),
    );
    const layout = getNightLineLayout(night, WIDTH, hourOf(night));
    const x = (clock: string) => getLineX(layout.axis, at(clock));

    expect(layout.levels).toHaveLength(2);
    expect(layout.levels[0].x).toBeCloseTo(x('20:00'), 9);
    expect(layout.levels[0].width).toBeCloseTo(x('21:30') - x('20:00'), 9);
    expect(layout.levels[1].x).toBeCloseTo(x('21:30'), 9);
    expect(layout.levels[1].width).toBeCloseTo(x('22:30') - x('21:30'), 9);
  });
});

/** A night in Prague over the hour the clocks go back, 25 October 2026. */
function fallBackNight(): SessionNight {
  // 00:00 UTC is 02:00 summer time and 01:00 UTC is 02:00 winter time.
  const utc = (hours: number) => Date.UTC(2026, 9, 25) + hours * 60 * 60 * 1000;
  const session = timedSession([
    ['beer', '20:00'],
    ['beer', '21:00'],
  ]);
  const [entry] = Object.values(session.entries ?? {});
  return timedNightOf({
    ...session,
    timezone: 'Europe/Prague',
    start_time: utc(-0.75),
    end_time: utc(2),
    entries: Object.fromEntries(
      [-0.5, 0.25, 1.25].map((hours, index) => [
        `e${index}`,
        {...entry, ts: utc(hours), created_at: utc(hours)},
      ]),
    ),
  });
}

describe('the night the clocks go back', () => {
  const night = fallBackNight();

  it('names the hour told twice once on the line, keeping both ticks', () => {
    const layout = getNightLineLayout(night, WIDTH, hourOf(night));

    expect(
      layout.hours.map(({ts}) => formatNightTime(ts, night.timezone)),
    ).toEqual(['01:00', '02:00', '02:00', '03:00']);
    expect(layout.hours.map(({label}) => label)).toEqual([
      '01:00',
      '02:00',
      undefined,
      '03:00',
    ]);
  });

  it('says the hour told twice as one where the line runs past it', () => {
    const label = getNightLineLabel(night, hourOf(night), translate);

    expect(label.split('. ')).toEqual([
      'sessionNight.span:{"from":"01:00","to":"03:00"}',
      'sessionNight.hour:{"from":"01:00","to":"02:00","drinkCount":1}',
      'sessionNight.hour:{"from":"02:00","to":"03:00","drinkCount":2}',
    ]);
  });
});

describe('getNightLineLabel', () => {
  it('says the whole hours and the drinks between them', () => {
    const label = getNightLineLabel(
      PUB_QUIZ_NIGHT,
      hourOf(PUB_QUIZ_NIGHT),
      translate,
    );

    expect(label.split('. ')).toEqual([
      'sessionNight.span:{"from":"20:00","to":"02:00"}',
      'sessionNight.hour:{"from":"20:00","to":"21:00","drinkCount":2}',
      'sessionNight.hour:{"from":"21:00","to":"22:00","drinkCount":1}',
      'sessionNight.hour:{"from":"22:00","to":"23:00","drinkCount":1}',
      'sessionNight.hour:{"from":"23:00","to":"00:00","drinkCount":2}',
      'sessionNight.hour:{"from":"00:00","to":"01:00","drinkCount":1}',
      'sessionNight.hour:{"from":"01:00","to":"02:00","drinkCount":1}',
    ]);
  });

  it('names no time but whole hours, and leaves out hours without drinks', () => {
    const night = timedNightOf(
      timedSession([
        ['beer', '20:35'],
        ['small_beer', '23:10', 0.5],
      ]),
    );
    const label = getNightLineLabel(night, hourOf(night), translate);

    expect(label).not.toMatch(/\d{2}:(?!00)\d{2}/);
    expect(label.split('. ')).toEqual([
      'sessionNight.span:{"from":"20:00","to":"00:00"}',
      'sessionNight.hour:{"from":"20:00","to":"21:00","drinkCount":1}',
      'sessionNight.hour:{"from":"23:00","to":"00:00","drinkCount":0.5}',
    ]);
  });
});

describe('the line during a play, frame by frame', () => {
  const timeline: SessionReplayTimeline = timelineOf(PUB_QUIZ_NIGHT);
  const layout = getNightLineLayout(
    PUB_QUIZ_NIGHT,
    WIDTH,
    hourOf(PUB_QUIZ_NIGHT),
  );
  const groupAt = (index: number) => timeline.night?.groups[index].at ?? NaN;

  it('moves the marker with the clock and has none at rest', () => {
    expect(getNightMarkerX(0, timeline, layout.axis)).toBeCloseTo(
      layout.marks[0].x,
      9,
    );
    expect(getNightMarkerX(groupAt(3), timeline, layout.axis)).toBeCloseTo(
      layout.marks[3].x,
      9,
    );
    const halfway = (groupAt(1) + groupAt(2)) / 2;
    expect(getNightMarkerX(halfway, timeline, layout.axis)).toBeCloseTo(
      getLineX(layout.axis, getSessionReplayClock(halfway, timeline) ?? NaN),
      9,
    );
    expect(
      getNightMarkerX(timeline.duration, timeline, layout.axis),
    ).toBeUndefined();
  });

  it('brings each mark in as the marker gets to it', () => {
    expect(getNightMarkGrowth(groupAt(2), timeline, 2)).toBe(0);
    expect(getNightMarkGrowth(groupAt(2) + 1, timeline, 2)).toBeGreaterThan(0);
    expect(getNightMarkGrowth(groupAt(2) + 140, timeline, 2)).toBe(1);
    expect(getNightMarkGrowth(groupAt(2) - 1, timeline, 3)).toBe(0);
    // Whole at rest, and where the play doesn't know the group.
    expect(getNightMarkGrowth(timeline.duration, timeline, 6)).toBe(1);
    expect(getNightMarkGrowth(0, timeline, 99)).toBe(1);
  });

  it('brings in a mark the play gets to late whole before the play ends', () => {
    const late: SessionReplayTimeline = {
      ...timeline,
      night: timeline.night && {
        ...timeline.night,
        groups: timeline.night.groups.map((group, index) =>
          index === 6 ? {...group, at: timeline.duration - 20} : group,
        ),
      },
    };
    const lastStart = timeline.duration - 140;

    expect(getNightMarkGrowth(lastStart, late, 6)).toBe(0);
    expect(getNightMarkGrowth(lastStart + 70, late, 6)).toBeGreaterThan(0);
    expect(getNightMarkGrowth(timeline.duration - 1, late, 6)).toBeGreaterThan(
      0.99,
    );
  });
});

describe('SessionNightLine', () => {
  const timeline = timelineOf(PUB_QUIZ_NIGHT);

  it('is one picture to a screen reader, saying the hours and the drinks', () => {
    renderLine(PUB_QUIZ_NIGHT);
    const line = screen.getByRole('image');

    expect(line.props.accessibilityLabel).toBe(
      getNightLineLabel(PUB_QUIZ_NIGHT, hourOf(PUB_QUIZ_NIGHT), translate),
    );
  });

  it('draws nothing but its own box until it knows its width', () => {
    render(<SessionNightLine night={PUB_QUIZ_NIGHT} />);
    expect(screen.queryByTestId('session-night-levels', HIDDEN)).toBeNull();
    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
  });

  it('stands at rest without a drive: every mark whole, the levels uncovered, no marker', () => {
    renderLine(PUB_QUIZ_NIGHT);

    expect(screen.queryByTestId('session-night-marker', HIDDEN)).toBeNull();
    for (let index = 0; index < 7; index++) {
      expect(styleOf(`session-night-mark-group-${index}`).opacity).toBe(1);
    }
    expect(screen.getAllByTestId(/^session-night-level-/, HIDDEN)).toHaveLength(
      PUB_QUIZ_NIGHT.levels.length,
    );
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('shows the marks the marker has passed, and only those, during a play', () => {
    const time = (groupAtOf(timeline, 3) + groupAtOf(timeline, 4)) / 2;
    renderLine(PUB_QUIZ_NIGHT, {time: makeClock(time), timeline});

    [0, 1, 2, 3].forEach(index => {
      expect(styleOf(`session-night-mark-group-${index}`).opacity).toBe(1);
    });
    [4, 5, 6].forEach(index => {
      expect(styleOf(`session-night-mark-group-${index}`).opacity).toBe(0);
    });
    const marker = styleOf('session-night-marker');
    const layout = getNightLineLayout(
      PUB_QUIZ_NIGHT,
      WIDTH,
      hourOf(PUB_QUIZ_NIGHT),
    );
    expect(marker.opacity).toBe(1);
    expect(translateXOf(marker)).toBeCloseTo(
      getNightMarkerX(time, timeline, layout.axis) ?? NaN,
      9,
    );
  });

  it("uncovers the levels' colours up to the marker during a play", () => {
    const time = (groupAtOf(timeline, 2) + groupAtOf(timeline, 3)) / 2;
    renderLine(PUB_QUIZ_NIGHT, {time: makeClock(time), timeline});
    const layout = getNightLineLayout(
      PUB_QUIZ_NIGHT,
      WIDTH,
      hourOf(PUB_QUIZ_NIGHT),
    );
    const markerX = getNightMarkerX(time, timeline, layout.axis) ?? NaN;
    const covered = Math.round(WIDTH - markerX);

    expect(covered).toBeGreaterThan(0);
    expect(covered).toBeLessThan(WIDTH);
    // The window is moved left by what's covered, and the levels in it back
    // by as much, so they stay where they are at rest.
    expect(translateXOf(styleOf('session-night-levels-window'))).toBe(-covered);
    expect(translateXOf(styleOf('session-night-levels-held'))).toBe(covered);
  });

  it('leaves the levels where they are at rest, uncovered', () => {
    renderLine(PUB_QUIZ_NIGHT, {time: makeClock(PLAY_MAX), timeline});

    // Moved by nothing, either way (-0 for the window).
    expect(
      Math.abs(translateXOf(styleOf('session-night-levels-window')) ?? NaN),
    ).toBe(0);
    expect(
      Math.abs(translateXOf(styleOf('session-night-levels-held')) ?? NaN),
    ).toBe(0);
  });

  it('draws the line at rest from the clock at the end, with no marker', () => {
    renderLine(PUB_QUIZ_NIGHT, {time: makeClock(PLAY_MAX), timeline});

    expect(styleOf('session-night-marker').opacity).toBe(0);
    for (let index = 0; index < 7; index++) {
      expect(styleOf(`session-night-mark-group-${index}`).opacity).toBe(1);
    }
  });

  it('is empty at the first frame of a play, with the marker at the first drink', () => {
    renderLine(PUB_QUIZ_NIGHT, {time: makeClock(0), timeline});

    for (let index = 0; index < 7; index++) {
      expect(styleOf(`session-night-mark-group-${index}`).opacity).toBe(0);
    }
    expect(styleOf('session-night-marker').opacity).toBe(1);
  });
});

describe('photos on the line', () => {
  function feedPhoto(id: string, ts: number): FeedPhoto {
    return {
      id,
      photo: {path: `path/${id}`, w: 800, h: 600, added_at: ts, added_by: 'me'},
      signed: {url: id, expires_at: 2e12},
    };
  }
  // The first photo of the page, one more on the night, one after the last
  // drink, and one of the next day.
  const PHOTOS = [
    feedPhoto('first', at('20:15')),
    feedPhoto('second', at('21:40')),
    feedPhoto('late', at('01:08')),
    feedPhoto('next-day', at('01:10') + 9 * 60 * 60 * 1000),
  ];
  const timeline = getNightReplayTimeline(
    numbersOf(PUB_QUIZ_SESSION),
    PUB_QUIZ_NIGHT,
    PHOTOS.map(({id, photo}) => ({id, ts: photo.added_at})),
  );
  if (!timeline) {
    throw new Error('This night should have a play.');
  }
  const tileAt = (id: string) =>
    timeline.photos?.find(photo => photo.id === id)?.at ?? NaN;

  function renderPhotos(photos?: FeedPhoto[], replay?: SessionReplayDrive) {
    render(
      <SessionNightLine
        night={PUB_QUIZ_NIGHT}
        photos={photos}
        replay={replay}
      />,
    );
    fireEvent(screen.getByTestId('session-night-line'), 'layout', {
      nativeEvent: {layout: {x: 0, y: 0, width: WIDTH, height: 56}},
    });
  }

  it('stand at their times, the first photo too, and the ones off the night do not', () => {
    renderPhotos(PHOTOS);
    const {axis} = getNightLineLayout(
      PUB_QUIZ_NIGHT,
      WIDTH,
      hourOf(PUB_QUIZ_NIGHT),
    );
    PHOTOS.slice(0, 3).forEach(({id, photo}) => {
      expect(styleOf(`session-night-tile-${id}`)).toMatchObject({
        left: getLineX(axis, photo.added_at),
        opacity: 1,
      });
    });
    expect(
      screen.queryByTestId('session-night-tile-next-day', HIDDEN),
    ).toBeNull();
  });

  it('come in as the marker passes them, growing as a mark does', () => {
    const start = tileAt('second');
    const growthAt = (time: number) =>
      getNightTileGrowth(time, timeline, 'second');
    expect(growthAt(start)).toBe(0);
    expect(growthAt(start + CONST.SESSION_REPLAY.GROW)).toBe(1);

    renderPhotos(PHOTOS, {time: makeClock(start), timeline});
    expect(styleOf('session-night-tile-first').opacity).toBe(1);
    expect(styleOf('session-night-tile-second').opacity).toBe(0);
    expect(styleOf('session-night-tile-late').opacity).toBe(0);
  });

  it('are whole by the end of the play and at rest, also one after the last drink', () => {
    expect(
      getNightTileGrowth(timeline.duration - 0.001, timeline, 'late'),
    ).toBeCloseTo(1);
    renderPhotos(PHOTOS, {time: makeClock(PLAY_MAX), timeline});
    expect(styleOf('session-night-tile-late').opacity).toBe(1);
  });

  it('are said by how many there are, with no time', () => {
    renderPhotos(PHOTOS);
    expect(
      screen.getByTestId('session-night-line').props.accessibilityLabel,
    ).toBe(
      `${getNightLineLabel(PUB_QUIZ_NIGHT, hourOf(PUB_QUIZ_NIGHT), translate)}. sessionNight.photos:{"photoCount":3}`,
    );
  });

  it.each([
    [1, '1 photo', '1 fotografie'],
    [2, '2 photos', '2 fotografie'],
    [4, '4 photos', '4 fotografie'],
    [5, '5 photos', '5 fotografií'],
    [12, '12 photos', '12 fotografií'],
    [22, '22 photos', '22 fotografií'],
  ])('are counted in words that fit %i', (photoCount, english, czech) => {
    expect(en.sessionNight.photos({photoCount})).toBe(english);
    expect(csCz.sessionNight.photos({photoCount})).toBe(czech);
  });

  it('change nothing on a line that has none', () => {
    renderPhotos();
    const without = JSON.stringify(screen.toJSON());
    screen.unmount();
    renderPhotos([PHOTOS[3]]);
    expect(JSON.stringify(screen.toJSON())).toBe(without);
    expect(screen.queryByTestId('session-night-tiles', HIDDEN)).toBeNull();
  });
});

describe('SessionNightSection', () => {
  it('is a section called the night, with the line in it', () => {
    render(<SessionNightSection night={PUB_QUIZ_NIGHT} />);

    expect(screen.getByText('sessionNight.title')).toBeTruthy();
    expect(screen.getByTestId('session-night-line', HIDDEN)).toBeTruthy();
  });
});

function groupAtOf(timeline: SessionReplayTimeline, index: number): number {
  return timeline.night?.groups[index].at ?? NaN;
}
