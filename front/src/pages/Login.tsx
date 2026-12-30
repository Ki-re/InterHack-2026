import { type FormEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { useAuth, type UserRole } from "@/auth/auth-context";
import { Header, useGoClick } from "@/components/shell/Header";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useTranslation } from "@/contexts/LanguageContext";
import { endDemo } from "@/demo/session";
import { useGo } from "@/lib/navigate";

type InvalidFields = { email: boolean; password: boolean };

/** Sign-in view in the editorial design system: header, segmented role picker, and trial form (T25). */
export function Login() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const go = useGo();
  const goClick = useGoClick();
  const submittingRef = useRef(false);

  const [role, setRole] = useState<UserRole>("regional_manager");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<InvalidFields>({ email: false, password: false });
  const [isSubmitting, setIsSubmitting] = useState(false);

  function describedBy(field: keyof InvalidFields): string | undefined {
    if (!error) return undefined;
    if (invalid.email || invalid.password) return invalid[field] ? "login-error" : undefined;
    return "login-error";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setInvalid({ email: false, password: false });

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");

    const missingEmail = !email.trim();
    const missingPassword = !password.trim();
    if (missingEmail || missingPassword) {
      setInvalid({ email: missingEmail, password: missingPassword });
      setError(t("login.error_required"));
      submittingRef.current = false;
      return;
    }

    setIsSubmitting(true);
    try {
      endDemo();
      const user = await login({ email, password, role });
      go(user.role === "regional_manager" ? "/regional-dashboard" : "/dashboard", {
        replace: true,
      });
    } catch (caughtError) {
      setInvalid({ email: true, password: true });
      setError(caughtError instanceof Error ? caughtError.message : t("login.error_failed"));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <Header home="/" label="" />
      <main id="main" tabIndex={-1} style={{ padding: "clamp(24px, 5vh, 56px) var(--pad) 48px" }}>
        <div style={{ maxWidth: 460, marginInline: "auto", width: "100%" }}>
          <h1 className="h1">{t("login.title")}</h1>
          <p className="muted" style={{ marginTop: 10 }}>
            {t("login.mock_login")}
          </p>

          <form className="form" style={{ marginTop: 28 }} noValidate onSubmit={handleSubmit}>
            <fieldset>
              <legend className="l">{t("login.role_selector.label")}</legend>
              <Segmented<UserRole>
                name="role"
                label={t("login.role_selector.label")}
                options={[
                  ["regional_manager", t("login.role_selector.regional")],
                  ["sales_delegate", t("login.role_selector.delegate")],
                ]}
                value={role}
                onChange={setRole}
              />
              <p className="note" style={{ marginTop: 8 }}>
                {role === "regional_manager"
                  ? t("login.role_selector.regional_desc")
                  : t("login.role_selector.delegate_desc")}
              </p>
            </fieldset>

            <div>
              <label className="l" htmlFor="login-email">
                {t("login.email")}
              </label>
              <input
                key={role}
                className="fld"
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                defaultValue={
                  role === "regional_manager" ? "regional@inibsa.local" : "delegado@inibsa.local"
                }
                aria-invalid={invalid.email || undefined}
                aria-describedby={describedBy("email")}
                style={invalid.email ? { borderColor: "var(--red)" } : undefined}
              />
            </div>

            <div>
              <label className="l" htmlFor="login-password">
                {t("login.password")}
              </label>
              <input
                className="fld"
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                defaultValue="demo1234"
                aria-invalid={invalid.password || undefined}
                aria-describedby={describedBy("password")}
                style={invalid.password ? { borderColor: "var(--red)" } : undefined}
              />
            </div>

            {error && (
              <p
                id="login-error"
                role="alert"
                style={{ color: "var(--red)", fontSize: "0.9375rem", fontWeight: 550 }}
              >
                {error}
              </p>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "12px 20px",
                marginTop: 4,
              }}
            >
              <Button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting || undefined}
              >
                {isSubmitting ? t("login.entering") : t("login.submit")}
              </Button>
              <Link className="play" to="/demo" onClick={goClick("/demo")}>
                {t("ui.land.enter")}
              </Link>
            </div>
          </form>
        </div>
      </main>
    </>
  );
}
