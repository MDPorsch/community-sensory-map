// P1 scaffold: the public Worker is implemented in phase P2. Until then every request fails closed
// with an honest 503 so nothing can mistake this build for a working site.
export default {
  async fetch(): Promise<Response> {
    return new Response('Sensory Map public site: not implemented in this build (phase P1 scaffold).\n', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
    });
  },
};
