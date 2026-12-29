import type {
  APIRequestContext,
  BrowserContext,
  Request,
} from '@playwright/test';

type Answer = {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
};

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
  /** The kept answer, or the server's when there is none yet. */
  get: (request: Request) => Promise<Answer>;
};

/**
 * What of the headers is replayed: the type, and what lets the page read an
 * answer from another origin. Not the server's time, which would be an old one.
 */
const KEPT_HEADERS = /^(?:content-type|access-control-.+)$/;

const today = () => new Date().toDateString();

/**
 * `server` has to outlive the tests. Many of them are over, or on another page,
 * before the answer is in, and one that a browser context asked for is gone with
 * it, so the next test would ask again.
 */
function createSuggestionsAnswer(server: APIRequestContext): SuggestionsAnswer {
  let kept: {day: string; answer: Promise<Answer>} | undefined;

  const ask = async (request: Request): Promise<Answer> => {
    const response = await server.fetch(request);
    return {
      status: response.status(),
      headers: Object.fromEntries(
        Object.entries(response.headers()).filter(([name]) =>
          KEPT_HEADERS.test(name),
        ),
      ),
      body: await response.body(),
    };
  };

  return {
    get: async request => {
      // The app asks again on the next day.
      if (kept?.day !== today()) {
        kept = {day: today(), answer: ask(request)};
      }
      const current = kept;
      const forget = () => {
        if (kept === current) {
          kept = undefined;
        }
      };
      try {
        const answer = await current.answer;
        if (answer.status !== 200) {
          forget();
        }
        return answer;
      } catch (error) {
        forget();
        throw error;
      }
    },
  };
}

/**
 * Answers `context`'s reads of the friend suggestions from `suggestionsAnswer`.
 * Only for contexts signed in to the shared test account. A spec's own
 * `page.route` handlers run first, so a made-up answer never gets here.
 */
async function installSuggestionsAnswer(
  context: BrowserContext,
  suggestionsAnswer: SuggestionsAnswer,
): Promise<void> {
  await context.route(
    url => url.pathname === '/v1/friends/suggestions',
    async route => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      let answer: Answer;
      try {
        answer = await suggestionsAnswer.get(route.request());
      } catch {
        // The server couldn't be reached, which the app takes as being offline.
        // Passed on, the error would fail the test and print the request with
        // the account's token.
        await route.abort();
        return;
      }
      await route.fulfill(answer);
    },
  );
}

export {createSuggestionsAnswer, installSuggestionsAnswer};
export type {SuggestionsAnswer};
