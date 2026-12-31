// Who is signed in. No network code here: main.tsx passes the sign-in call in.
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { withStorage } from "@/lib/storage";

import { authToken, onSessionRejected, setAuthToken } from "./token";

const STORAGE_KEY = "inibsa.salesDelegateSession";
/** The delegate a manager chose on the delegate screens (workspace/RealWorkspace.tsx). */
export const DELEGATE_KEY = "keepinibsa.delegate";

export type UserRole = "sales_delegate" | "regional_manager";

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  role: UserRole;
};

export type AuthCredentials = {
  email: string;
  password: string;
};

export type Session = {
  token: string;
  user: AuthUser;
};

export type SignIn = (credentials: AuthCredentials, signal: AbortSignal) => Promise<Session>;

export class SignInError extends Error {
  constructor(readonly kind: "credentials" | "busy" | "superseded" | "unreachable") {
    super(kind);
  }
}

type AuthContextValue = {
  user: AuthUser | null;
  /** The last session ended without a sign-out here. */
  expired: boolean;
  isLoading: boolean;
  login: (credentials: AuthCredentials, signal: AbortSignal) => Promise<AuthUser>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** The one check of a session's shape, for what is stored and for what the server answers. */
export function asSession({ token, user }: Session): Session | null {
  const valid =
    typeof token === "string" &&
    token.trim() !== "" &&
    !token.startsWith("mock-token") &&
    Number.isInteger(user.id) &&
    typeof user.name === "string" &&
    typeof user.email === "string" &&
    (user.role === "sales_delegate" || user.role === "regional_manager");
  return valid ? { token, user } : null;
}

function parseSession(raw: string): Session | null {
  try {
    return asSession(JSON.parse(raw) as Session);
  } catch {
    return null;
  }
}

const storedValue = () => withStorage(() => localStorage.getItem(STORAGE_KEY));

/** The stored session; anything else under its key is removed. */
function readStoredSession(): Session | null {
  const raw = storedValue();
  if (!raw) return null;
  const session = parseSession(raw);
  if (!session) withStorage(() => localStorage.removeItem(STORAGE_KEY));
  return session;
}

const storedToken = () => parseSession(storedValue() ?? "")?.token ?? null;

/** Another tab may have stored a newer session: that one stays. */
function removeStoredSession(token: string | null) {
  if (token && storedToken() === token) withStorage(() => localStorage.removeItem(STORAGE_KEY));
}

/** Signing out starts here, at the click: no request and no reload uses the session while its screens leave. */
export function startSignOut() {
  removeStoredSession(authToken());
  setAuthToken(null);
}

export const hasStoredSession = () => readStoredSession() !== null;

export function AuthProvider({ signIn, children }: { signIn: SignIn; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => {
    const stored = readStoredSession();
    // before the first render of the screens: their requests start in effects that run before ours
    setAuthToken(stored?.token ?? null);
    return stored;
  });
  const [expired, setExpired] = useState(false);
  /** How often another tab signed in or out. */
  const elsewhere = useRef(0);

  /** Nothing of one account may reach the next: the cache goes before the screens change. */
  const replaceSession = useCallback(
    (next: Session | null) => {
      queryClient.clear();
      withStorage(() => sessionStorage.removeItem(DELEGATE_KEY));
      setAuthToken(next?.token ?? null);
      setSession(next);
    },
    [queryClient],
  );

  useEffect(() => {
    const end = () => {
      replaceSession(null);
      setExpired(true);
    };
    onSessionRejected(() => {
      removeStoredSession(authToken());
      end();
    });
    // another tab signed out or in
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORAGE_KEY) return;
      elsewhere.current += 1;
      const token = authToken();
      if (token && storedToken() !== token) end();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [replaceSession]);

  const login = useCallback(
    async (credentials: AuthCredentials, signal: AbortSignal) => {
      const before = [elsewhere.current, storedToken()].join();
      const next = await signIn(credentials, signal);
      signal.throwIfAborted();
      // Another tab signed in or out while this answer was on its way: what happened there is newer.
      // Both are compared, as the event of the other tab may still be on its way.
      if ([elsewhere.current, storedToken()].join() !== before) throw new SignInError("superseded");
      replaceSession(next);
      setExpired(false);
      withStorage(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(next)));
      return next.user;
    },
    [signIn, replaceSession],
  );

  const logout = useCallback(() => {
    removeStoredSession(authToken());
    replaceSession(null);
    setExpired(false);
  }, [replaceSession]);

  const value = useMemo(
    () => ({ user: session?.user ?? null, expired, isLoading: false, login, logout }),
    [session, expired, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
