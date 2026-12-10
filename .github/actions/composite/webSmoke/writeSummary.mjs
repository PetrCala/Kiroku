// Writes the web smoke results to the job summary from Playwright's JSON report.
//
// Usage: SUITE_OUTCOME=<step outcome> node writeSummary.mjs <report.json>
//
// The verdict comes from the suite step's outcome, so the summary can't disagree
// with the job's colour. Test error output is left out on purpose: Playwright's
// call log quotes whatever a test typed into a form.
import fs from 'node:fs';

const [reportPath] = process.argv.slice(2);
const outcome = process.env.SUITE_OUTCOME;

const oneLine = text => String(text).replace(/\s+/g, ' ').trim();

const markdown = text =>
  oneLine(text)
    .replace(/[\\`*_[\]|]/g, '\\$&')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function collectTests(suite, titles = []) {
  const own = (suite.specs ?? []).flatMap(spec =>
    spec.tests.map(test => ({
      ...test,
      name: [spec.file, ...titles, spec.title].join(' › '),
    })),
  );
  const nested = (suite.suites ?? []).flatMap(child =>
    collectTests(child, [...titles, child.title]),
  );
  return [...own, ...nested];
}

function skipReason(test) {
  const annotation = test.annotations.find(
    ({type}) => type === 'skip' || type === 'fixme',
  );
  if (annotation?.description) {
    return annotation.description;
  }
  return `no reason given (test.${annotation?.type ?? 'skip'})`;
}

// Playwright reports a test that never ran (a serial group stopped by a failure,
// the suite's time limit) as skipped too. `expectedStatus` tells them apart.
function kindOf(test) {
  switch (test.status) {
    case 'expected':
      return 'passed';
    case 'unexpected':
      return 'failed';
    case 'flaky':
      return 'flaky';
    default:
      return test.expectedStatus === 'skipped' ? 'skipped' : 'didNotRun';
  }
}

function readReport() {
  try {
    return JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch {
    return null;
  }
}

function section(title, tests, describe = test => markdown(test.name)) {
  if (tests.length === 0) {
    return [];
  }
  return [`#### ${title}`, '', ...tests.map(t => `- ${describe(t)}`), ''];
}

const verdicts = {
  success: '✅ Web smoke passed',
  failure: '❌ Web smoke failed',
};
const lines = [`### ${verdicts[outcome] ?? '❌ Web smoke did not run'}`, ''];
const report = readReport();
let headline = 'No report was written. See the job log.';

if (report) {
  const tests = report.suites.flatMap(suite => collectTests(suite));
  const byKind = kind => tests.filter(test => kindOf(test) === kind);
  const passed = byKind('passed');
  const failed = byKind('failed');
  const flaky = byKind('flaky');
  const skipped = byKind('skipped');
  const didNotRun = byKind('didNotRun');

  headline = `${passed.length} passed, ${failed.length} failed, ${flaky.length} flaky, ${skipped.length} skipped`;
  if (didNotRun.length > 0) {
    headline += `, ${didNotRun.length} did not run`;
  }

  lines.push(
    '| Passed | Failed | Flaky | Skipped | Did not run |',
    '| --: | --: | --: | --: | --: |',
    `| ${passed.length} | ${failed.length} | ${flaky.length} | ${skipped.length} | ${didNotRun.length} |`,
    '',
    // First line of each only: the lines after it are the call log.
    // A thrown value that isn't an Error has `value` and no `message`.
    ...section('Errors outside any test', report.errors, error =>
      markdown(
        String(error.message ?? error.value)
          // eslint-disable-next-line no-control-regex
          .replace(/\u001b\[[0-9;]*m/g, '')
          .split('\n')[0],
      ).slice(0, 300),
    ),
    ...section('Failed', failed),
    ...section('Flaky (passed on retry)', flaky),
    ...section(
      'Skipped',
      skipped,
      test => `${markdown(test.name)}: ${markdown(skipReason(test))}`,
    ),
    ...section('Did not run', didNotRun),
  );
} else {
  lines.push(headline, '');
}

const summary = `${lines.join('\n')}\n`;
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  // Also an annotation, so the counts show without opening the summary.
  const level = outcome === 'success' ? 'notice' : 'error';
  process.stdout.write(`::${level} title=Web smoke::${headline}\n`);
} else {
  process.stdout.write(summary);
}
