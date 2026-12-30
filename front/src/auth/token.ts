// The bearer token of the signed-in session, for api/client.ts. No React, no network code.

let current: string | null = null;
let listener: (() => void) | null = null;

export const authToken = () => current;

export function setAuthToken(token: string | null) {
  current = token;
}

/** The auth context listens; it ends the session. */
export function onSessionRejected(handler: () => void) {
  listener = handler;
}

/** A request sent with `token` was refused. The token of an older session changes nothing. */
export function rejectToken(token: string) {
  if (token === current) listener?.();
}
