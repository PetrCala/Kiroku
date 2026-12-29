import type {BrowserContext, Request} from '@playwright/test';

/**
 * The server's answer about who to suggest as friends, kept for the worker.
 *
 * The app asks once a day and stores the answer. Every test starts as a device
 * that has never asked, though, so a run of short tests asks more often than the
 * server allows (ten times a minute for each user, `SUGGESTIONS_RATE_LIMIT_MAX`
 * in kiroku-api). The 429 is then a console error in whichever test comes next.
 *
 * So the first test to ask gets the real answer, and the later ones get the same
 * one from here, as a device that asked earlier in the day would have it. Only a
 * 200 is kept: anything else still reaches the test that got it, and the next
 * one asks again.
 */
type SuggestionsAnswer = {
  /** The day it was given on. The app asks again on the next one */
  day?: string;
  headers: Record<string, string>;
  body: string;
};

/**
 * What of the headers is replayed: the type, and what lets the page read an
 * answer from another origin. Not the server's time, which would be an old one.
 */
const KEPT_HEADERS = /^(?:content-type|access-control-.+)$/;

const today = () => new Date().toDateString();

function createSuggestionsAnswer(): SuggestionsAnswer {
  return {headers: {}, body: ''};
}

/** Keeps the first answer `context` gets, and gives it to every later request. */
async function installSuggestionsAnswer(
  context: BrowserContext,
  answer: SuggestionsAnswer,
): Promise<void> {
  // A spec's own `page.route` handlers run first. What they answer never gets
  // here, so a made-up answer isn't kept for the other specs.
  const sentToServer = new WeakSet<Request>();

  await context.route(
    url => url.pathname === '/v1/friends/suggestions',
    async route => {
      const request = route.request();
      if (request.method() !== 'GET') {
        await route.fallback();
        return;
      }
      if (answer.day !== today()) {
        sentToServer.add(request);
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 200,
        headers: answer.headers,
        body: answer.body,
      });
    },
  );

  context.on('response', async response => {
    if (response.status() !== 200 || !sentToServer.has(response.request())) {
      return;
    }
    try {
      const body = await response.text();
      Object.assign(answer, {
        day: today(),
        headers: Object.fromEntries(
          Object.entries(response.headers()).filter(([name]) =>
            KEPT_HEADERS.test(name),
          ),
        ),
        body,
      });
    } catch {
      // The test ended before the body was in. The next one asks again.
    }
  });
}

export {createSuggestionsAnswer, installSuggestionsAnswer};
export type {SuggestionsAnswer};
