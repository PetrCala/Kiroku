type Parameters =
  string | Record<string, unknown> | Array<Record<string, unknown>> | Error;
type ClientLoggingCallBack = (message: string, extraData: Parameters) => void;
type LoggerOptions = {
  isDebug: boolean;
  clientLoggingCallback: ClientLoggingCallBack;
};

export default class Logger {
  clientLoggingCallback: ClientLoggingCallBack;

  isDebug: boolean;

  constructor({isDebug, clientLoggingCallback}: LoggerOptions) {
    this.clientLoggingCallback = clientLoggingCallback;
    this.isDebug = isDebug;

    // Public Methods
    this.info = this.info.bind(this);
    this.alert = this.alert.bind(this);
    this.warn = this.warn.bind(this);
    this.hmmm = this.hmmm.bind(this);
    this.client = this.client.bind(this);
  }

  /**
   * Format a line for the console. Does nothing outside debug builds, so the
   * parameters are not even serialized there.
   *
   * @param parameters The parameters associated with the message
   */
  add(message: string, parameters: Parameters, extraData: Parameters = '') {
    if (!this.isDebug) {
      return;
    }

    this.client(`${message} - ${JSON.stringify(parameters)}`, extraData);
  }

  /**
   * Logs an informational message.
   *
   * @param message The message to log.
   * @param sendNow Ignored, as nothing is sent anywhere.
   * @param parameters The parameters to log along with the message
   * @param onlyFlushWithOthers Ignored, as nothing is sent anywhere.
   * @param extraData Passed to the console as a separate argument
   */
  info(
    message: string,
    sendNow = false,
    parameters: Parameters = '',
    onlyFlushWithOthers = false,
    extraData: Parameters = '',
  ) {
    const msg = `[info] ${message}`;
    this.add(msg, parameters, extraData);
  }

  /**
   * Logs an alert.
   *
   * @param message The message to alert.
   * @param parameters The parameters to log along with the message
   * @param includeStackTrace Must be disabled for testing
   */
  alert(
    message: string,
    parameters: Parameters = {},
    includeStackTrace = true,
  ) {
    const msg = `[alrt] ${message}`;
    const params = parameters;

    if (
      includeStackTrace &&
      typeof params === 'object' &&
      !Array.isArray(params)
    ) {
      params.stack = JSON.stringify(new Error().stack);
    }

    this.add(msg, params);
  }

  /**
   * Logs a warn.
   *
   * @param {String} message The message to warn.
   * @param {Object|String} parameters The parameters to log along with the message
   */
  warn(message: string, parameters: Parameters = '') {
    const msg = `[warn] ${message}`;
    this.add(msg, parameters);
  }

  /**
   * Logs a hmmm.
   *
   * @param message The message to hmmm.
   * @param parameters The parameters to log along with the message
   */
  hmmm(message: string, parameters: Parameters = '') {
    const msg = `[hmmm] ${message}`;
    this.add(msg, parameters);
  }

  /**
   * Logs a message in the browser console.
   *
   * @param message The message to log.
   */
  client(message: string, extraData: Parameters = '') {
    if (!this.clientLoggingCallback) {
      return;
    }

    this.clientLoggingCallback(message, extraData);
  }
}
