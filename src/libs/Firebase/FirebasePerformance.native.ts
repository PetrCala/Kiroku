import {getPerformance, trace} from '@react-native-firebase/perf';
import type {FirebasePerformanceTypes} from '@react-native-firebase/perf';

const activeTraces = new Map<string, FirebasePerformanceTypes.Trace>();

async function startTrace(traceName: string): Promise<void> {
  // The modular `trace()` export aliases its return type to
  // `FirebasePerformanceTypes.Module.Trace`, which TS resolves to `unknown`
  // (Module is a class, not a namespace, in the upstream types). Cast to the
  // actual Trace class type to restore method visibility.
  const traceInstance = trace(
    getPerformance(),
    traceName,
  ) as FirebasePerformanceTypes.Trace;
  await traceInstance.start();
  activeTraces.set(traceName, traceInstance);
}

async function stopTrace(traceName: string): Promise<void> {
  const traceInstance = activeTraces.get(traceName);
  if (!traceInstance) {
    return;
  }
  await traceInstance.stop();
  activeTraces.delete(traceName);
}

/**
 * Send a one-off trace whose numbers were measured elsewhere. The trace's own
 * duration is meaningless (it starts and stops at once); read the metrics.
 * Firebase allows 5 custom attributes and 32 metrics per trace, and metric
 * values are integers.
 */
async function recordTrace(
  traceName: string,
  metrics: Record<string, number>,
  attributes: Record<string, string>,
): Promise<void> {
  const traceInstance = trace(
    getPerformance(),
    traceName,
  ) as FirebasePerformanceTypes.Trace;
  Object.entries(attributes).forEach(([name, value]) => {
    traceInstance.putAttribute(name, value);
  });
  Object.entries(metrics).forEach(([name, value]) => {
    traceInstance.putMetric(name, Math.round(value));
  });
  await traceInstance.start();
  await traceInstance.stop();
}

export default {startTrace, stopTrace, recordTrace};
