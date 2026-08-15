export const API_URL =
  import.meta.env.WXT_API_URL ?? 'http://localhost:3000';

export const WEB_URL =
  import.meta.env.WXT_WEB_URL ?? 'http://localhost:3001';

/** Better Auth prefixes the cookie with `__Secure-` once it issues secure cookies. */
export const SESSION_COOKIES = [
  '__Secure-better-auth.session_token',
  'better-auth.session_token',
];
