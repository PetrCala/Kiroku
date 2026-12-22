/** The JSON body of an answer that refused the request, as the server sent it */
type HttpsErrorData = Record<string, unknown>;

type HttpsErrorArguments = {
  message: string;
  status?: string;
  title?: string;
  data?: HttpsErrorData;
};

/**
 * Custom error class useful for re-throwing fetch errors with status code or valid error responses with status 200 but non 200 jsonCode
 */
export default class HttpsError extends Error {
  name: string;

  status: string;

  title: string;

  /**
   * What the server said beside the status: kiroku-api's `message`, and the
   * `code` of a refusal with that code's details. Absent when the answer had no
   * readable body, or there was no answer.
   */
  data?: HttpsErrorData;

  constructor({message, status = '', title = '', data}: HttpsErrorArguments) {
    super(message);
    this.name = 'HttpsError';
    this.status = status;
    this.title = title;
    this.data = data;
  }
}
export type {HttpsErrorData};
