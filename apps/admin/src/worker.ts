// P1 scaffold: the admin Worker is implemented in phase P4 (Access JWT verification, roles, moderation).
// Fails closed for every request, including assets, until authentication exists.
export default {
  async fetch(): Promise<Response> {
    return new Response('Sensory Map admin: not implemented in this build (phase P1 scaffold).\n', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff' },
    });
  },
};
