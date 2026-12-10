import performance, {PerformanceObserver} from 'react-native-performance';
import type {BootTimeline} from '@libs/BootGate';
import * as Environment from '@libs/Environment/Environment';
import FirebasePerformance from '@libs/Firebase/FirebasePerformance';
import CONST from '@src/CONST';
import type {StartupMark} from './types';
import type StartupMetrics from './types';

let initialized = false;
let splashReported = false;

type Measure = {
  readonly name: string;
  readonly start: string;
  readonly end: string;
};

// Two halves of a cold start, settling at different moments, so each is flushed
// on its own. Keeping them apart means a splash animation that never completes
// (no `splashHidden` mark) can't swallow the launch numbers with it.
const LAUNCH_MEASURES: readonly Measure[] = [
  // OS process spawn → ContentProvider/AppDelegate first frame
  {name: 'nativeLaunch', start: 'nativeLaunchStart', end: 'nativeLaunchEnd'},
  // JS bundle parse + initial execution
  {name: 'runJsBundle', start: 'runJsBundleStart', end: 'runJsBundleEnd'},
  // Process spawn → first content visible (still behind the splash)
  {name: 'appStartup', start: 'nativeLaunchStart', end: 'contentAppeared'},
];

const SPLASH_MEASURES: readonly Measure[] = [
  // Process spawn → the splash gate opening. This is the part that moves when
  // the data the splash waits on gets slower or faster.
  {name: 'splashGate', start: 'nativeLaunchStart', end: 'splashHideStart'},
  // The hide itself: the native cross-dissolve plus the JS overlay animation.
  {name: 'splashHide', start: 'splashHideStart', end: 'splashHidden'},
  // Process spawn → splash gone, which is the number a user would recognize as
  // "how long the app took to start".
  {name: 'coldStart', start: 'nativeLaunchStart', end: 'splashHidden'},
];

/**
 * `console.debug` is stripped from every release bundle by
 * babel-plugin-transform-remove-console (see `babel.config.js`), so on a real
 * build these lines were compiled away and the timings went nowhere: measuring
 * a release build meant patching this file first. Ad-hoc and staging builds are
 * the ones worth profiling, so those write through `console.warn`, which the
 * plugin is configured to keep.
 *
 * Production stays on `console.debug` so shipped builds emit nothing, and
 * development keeps it too, otherwise every reload would raise a LogBox warning.
 */
function write(envName: string, label: string, duration: number): void {
  if (
    envName === CONST.ENVIRONMENT.ADHOC ||
    envName === CONST.ENVIRONMENT.STAGING
  ) {
    // eslint-disable-next-line no-console
    console.warn(label, duration);
    return;
  }
  console.debug(label, duration);
}

function report(measures: readonly Measure[]): void {
  const durations: Array<[string, number]> = [];

  measures.forEach(({name, start, end}) => {
    try {
      durations.push([name, performance.measure(name, start, end).duration]);
    } catch {
      // A mark may be unavailable in some configurations (e.g.
      // runJsBundle* is absent when running with a debugger attached).
    }
  });

  if (durations.length === 0) {
    return;
  }

  Environment.getEnvironment().then(envName => {
    durations.forEach(([name, duration]) => {
      write(envName, `Timing:${envName}.kiroku.${name}`, duration);
    });
  });
}

const BOOT_TIMELINE_TRACE = 'boot_splash';

/**
 * Native launch marks the boot trace carries, each as milliseconds since the
 * process started. With `mount_since_process_start_ms` they split a cold start
 * up to first content: native start until the JS runtime starts the bundle,
 * the bundle run itself (index.js and `additionalAppSetup`, so Firebase Auth's
 * init too), the bundle's end until the gate mounts, and the first frame of
 * content after that.
 */
const LAUNCH_MARK_METRICS = {
  runJsBundleStart: 'js_bundle_start_since_process_start_ms',
  runJsBundleEnd: 'js_bundle_end_since_process_start_ms',
  contentAppeared: 'content_appeared_since_process_start_ms',
} as const;

/**
 * The marks in LAUNCH_MARK_METRICS that exist so far, keyed by metric name.
 * Read when the splash goes away: iOS only publishes its native marks once
 * content has appeared, so they aren't there yet when the gate mounts.
 */
function getLaunchMarkMetrics(): Record<string, number> {
  const metrics: Record<string, number> = {};
  try {
    const [launchStart] = performance.getEntriesByName('nativeLaunchStart');
    if (!launchStart) {
      return metrics;
    }
    Object.entries(LAUNCH_MARK_METRICS).forEach(([mark, metric]) => {
      const [entry] = performance.getEntriesByName(mark);
      if (entry) {
        metrics[metric] = Math.round(entry.startTime - launchStart.startTime);
      }
    });
  } catch {
    // Telemetry must never be able to break a launch.
  }
  return metrics;
}

/** `coldStartRoute` -> `cold_start_route_ms`, the Firebase metric name. */
function toMetricName(name: string): string {
  return `${name.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)}_ms`;
}

/**
 * Flatten a boot timeline into Firebase Performance metrics (integers, at most
 * 32) and attributes (strings, at most 5). A gate that never resolved before
 * the splash went away has no metric, which is how a slow boot names its
 * culprit. `launchMarkMetrics` (see getLaunchMarkMetrics) are added as they
 * are. Exported for tests.
 */
function getBootTimelineTrace(
  timeline: BootTimeline,
  launchMarkMetrics: Record<string, number> = {},
): {
  metrics: Record<string, number>;
  attributes: Record<string, string>;
} {
  const metrics: Record<string, number> = {};
  Object.entries(timeline.readyAt).forEach(([gate, at]) => {
    if (at !== undefined) {
      metrics[toMetricName(gate)] = at;
    }
  });
  if (timeline.releasedAt !== undefined) {
    metrics.released_ms = timeline.releasedAt;
  }
  metrics.hidden_ms = timeline.hiddenAt;
  metrics.background_ms = timeline.backgroundMs;
  if (timeline.mountMsSinceProcessStart !== undefined) {
    metrics.mount_since_process_start_ms = timeline.mountMsSinceProcessStart;
  }
  Object.assign(metrics, launchMarkMetrics);
  return {
    metrics,
    attributes: {
      released_by: timeline.releasedBy,
      signed_in: timeline.signedIn,
      migration: timeline.migrationResult,
      app_state_at_mount: timeline.appStateAtMount,
    },
  };
}

const startupMetrics: StartupMetrics = {
  init: () => {
    if (initialized) {
      return;
    }
    initialized = true;

    const observer = new PerformanceObserver((list, obs) => {
      if (!list.getEntries().some(entry => entry.name === 'contentAppeared')) {
        return;
      }

      report(LAUNCH_MEASURES);
      obs.disconnect();
    });
    observer.observe({type: 'react-native-mark', buffered: true});
  },

  mark: (name: StartupMark) => {
    try {
      performance.mark(name);
    } catch {
      // Marking must never be able to break a launch.
      return;
    }

    // `splashHidden` closes the splash pair, so flush it here rather than from
    // the observer above: it is a mark this app records, not a react-native-mark.
    if (name === 'splashHidden' && !splashReported) {
      splashReported = true;
      report(SPLASH_MEASURES);
    }
  },

  getMsSinceProcessStart: () => {
    try {
      const [launchStart] = performance.getEntriesByName('nativeLaunchStart');
      if (!launchStart) {
        return undefined;
      }
      return Math.round(performance.now() - launchStart.startTime);
    } catch {
      return undefined;
    }
  },

  recordBootTimeline: (timeline: BootTimeline) => {
    let trace: ReturnType<typeof getBootTimelineTrace>;
    try {
      trace = getBootTimelineTrace(timeline, getLaunchMarkMetrics());
    } catch {
      return;
    }
    const {metrics, attributes} = trace;

    FirebasePerformance.recordTrace(
      BOOT_TIMELINE_TRACE,
      metrics,
      attributes,
    ).catch(() => {
      // Telemetry must never be able to break a launch.
    });

    Environment.getEnvironment().then(envName => {
      const tag = `${attributes.released_by},${attributes.app_state_at_mount}`;
      Object.entries(metrics).forEach(([name, value]) => {
        write(
          envName,
          `Timing:${envName}.kiroku.bootGate.${name}[${tag}]`,
          value,
        );
      });
    });
  },
};

export default startupMetrics;
export {getBootTimelineTrace};
