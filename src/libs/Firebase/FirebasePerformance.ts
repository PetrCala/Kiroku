// eslint-disable-next-line @typescript-eslint/no-unused-vars
function startTrace(_traceName: string): Promise<void> {
  return Promise.resolve();
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function stopTrace(_traceName: string): Promise<void> {
  return Promise.resolve();
}

function recordTrace(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _traceName: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _metrics: Record<string, number>,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _attributes: Record<string, string>,
): Promise<void> {
  return Promise.resolve();
}

export default {startTrace, stopTrace, recordTrace};
