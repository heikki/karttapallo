/**
 * Put `impl` in the place of `fetch` for a test. `impl` gets the URL as a
 * string. The test puts the real `fetch` back after it.
 */
export function fakeFetch(impl: (url: string) => Response | Promise<Response>) {
  async function fake(input: RequestInfo | URL) {
    return await impl(input instanceof Request ? input.url : input.toString());
  }
  globalThis.fetch = Object.assign(fake, {
    preconnect: globalThis.fetch.preconnect
  });
}
