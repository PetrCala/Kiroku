/**
 * The instant at which a clock in `timezone` shows `day` `time`, found with
 * `Intl` alone: tests that use it to check `ZonedTime` or what's built on it
 * don't check a function against itself. Where the clock shows it twice, the
 * first one.
 *
 * @param day `yyyy-MM-dd`
 * @param time `HH:mm`
 */
function getInstantOf(day: string, time: string, timezone: string): number {
  const wanted = Date.parse(`${day}T${time}:00Z`);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const quarter = 15 * 60 * 1000;
  // Clocks are between 12 hours behind and 14 hours ahead of UTC.
  for (let offset = 14 * 4; offset >= -12 * 4; offset--) {
    const ts = wanted - offset * quarter;
    const parts = Object.fromEntries(
      formatter.formatToParts(ts).map(({type, value}) => [type, value]),
    );
    if (
      `${parts.year}-${parts.month}-${parts.day}` === day &&
      `${parts.hour}:${parts.minute}` === time
    ) {
      return ts;
    }
  }
  throw new Error(`${timezone} never shows ${day} ${time}`);
}

export default getInstantOf;
