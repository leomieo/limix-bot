const actions = new Set(['google', 'complete', 'login', 'logout', 'register', 'verify', 'resend']);
export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    if (!pathname.startsWith('/api/studio/')) return env.ASSETS.fetch(request);
    const action = pathname.slice('/api/studio/'.length);
    const valid =
      action === 'account'
        ? request.method === 'GET'
        : actions.has(action) &&
          request.method === 'POST' &&
          request.headers.get('Origin') === origin &&
          request.headers.get('Content-Type') === 'application/json';
    if (!valid || !['https://limixmedia.com', 'https://www.limixmedia.com'].includes(origin)) {
      return new Response(null, { status: 403 });
    }
    const cookies = (request.headers.get('Cookie') || '')
      .split(/;\s*/)
      .filter((v) => /^__Host-studio(-flow)?=[\w-]+$/.test(v));
    const response = await fetch('https://tiktok.limixmedia.com' + pathname, {
      method: request.method,
      headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookies.join('; ') },
      redirect: 'manual',
      body: request.body,
    });
    if (!response.headers.get('Content-Type')?.startsWith('application/json'))
      return new Response(null, { status: 502 });
    const headers = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    for (const cookie of response.headers.getAll('Set-Cookie')) {
      if (/^__Host-studio(-flow)?=/.test(cookie)) headers.append('Set-Cookie', cookie);
    }
    return new Response(response.body, { status: response.status, headers });
  },
};
