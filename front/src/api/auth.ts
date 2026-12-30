import { ApiError, apiRequest } from "@/api/client";
import { SignInError, asSession, type AuthUser, type SignIn } from "@/auth/auth-context";

type LoginResponse = { access_token: string; user: AuthUser };

export const signIn: SignIn = async (credentials, signal) => {
  try {
    const { access_token, user } = await apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
      signal,
    });
    const { id, name, email, role } = user;
    const session = asSession({ token: access_token, user: { id, name, email, role } });
    if (!session) throw new Error("not a session");
    return session;
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 0;
    // 422: a password the server's length rules refuse
    throw new SignInError(
      status === 401 || status === 422 ? "credentials" : status === 429 ? "busy" : "unreachable",
    );
  }
};
