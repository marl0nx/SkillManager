/**
 * Local API guard. When the CLI starts the server it passes SKILLMGR_TOKEN and
 * opens the page with `?token=…`. The first request sets an httpOnly cookie;
 * every later /api request must carry it. Requests from other websites cannot
 * read or set it, which blocks CSRF against the local API.
 * Without SKILLMGR_TOKEN (plain `bun run dev`) the guard stays off.
 */
const TOKEN = process.env.SKILLMGR_TOKEN
const COOKIE = 'skillmgr_token'

export default defineEventHandler((event) => {
  if (!TOKEN) return
  const url = getRequestURL(event)

  // The page arrives with ?token=… on any route: set the cookie and drop the
  // token from the address bar so it does not end up in history or bookmarks.
  if (url.searchParams.get('token') === TOKEN && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/_nuxt/')) {
    setCookie(event, COOKIE, TOKEN, { httpOnly: true, sameSite: 'strict', path: '/' })
    return sendRedirect(event, '/', 302)
  }

  if (!url.pathname.startsWith('/api/')) return

  const cookies = parseCookies(event)
  if (cookies[COOKIE] === TOKEN) return
  if (url.searchParams.get('token') === TOKEN) {
    setCookie(event, COOKIE, TOKEN, { httpOnly: true, sameSite: 'strict', path: '/' })
    return
  }
  throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
})
