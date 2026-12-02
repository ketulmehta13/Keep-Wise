/**
 * Failure while fetching or extracting content.
 * `permanent` errors (blocked host, 404, unsupported type) are not retried.
 */
export class ScrapeError extends Error {
  readonly permanent: boolean;

  constructor(message: string, permanent = false) {
    super(message);
    this.name = 'ScrapeError';
    this.permanent = permanent;
  }
}
