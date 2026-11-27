import site from './dist/server/index.js';
import {d1Files} from './d1-files.mjs';

export default {
  async fetch(request, env, context) {
    const identity = await context.access?.getIdentity().catch(() => null);
    if (!identity?.email) {
      return new Response('Cloudflare Access sign-in is required.', {
        status: 403, headers: {'Cache-Control':'no-store'}
      });
    }
    const url = new URL(request.url);
    if (url.pathname === '/signin-with-chatgpt') {
      const destination = url.searchParams.get('returnTo') === '/centre-admin' ? '/centre-admin' : '/login';
      return Response.redirect(new URL(destination, url.origin), 303);
    }
    const headers = new Headers(request.headers);
    for (const key of [...headers.keys()]) {
      if (key.startsWith('oai-authenticated-')) headers.delete(key);
    }
    headers.set('oai-authenticated-user-id', identity.sub || identity.user_uuid || identity.email.toLowerCase());
    headers.set('oai-authenticated-user-email', identity.email.toLowerCase());
    return site.fetch(new Request(request,{headers}),{...env,BUCKET:d1Files(env.DB)});
  }
};
