
"use client";

import { useEffect, useState, FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";
import { Link } from "../../../i18n/navigation";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function ResetPasswordPage() {
  const locale = useLocale();
  const t = useTranslations("ResetPassword");

  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") || "");
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!token) {
      setError(t("invalidToken"));
      return;
    }

    if (password !== confirmPassword) {
      setError(t("passwordMismatch"));
      return;
    }

    setLoading(true);

    try {
      const response = await apiFetch(locale, `${API_URL}/auth/reset-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(", ")
            : data.message || t("error"),
        );
      }

      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("unexpectedError"),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="flex min-h-screen items-center justify-center bg-[#0c0c0d] px-5 py-12 text-[#f4f0e8]"
    >
      <div className="w-full max-w-md">
        <Link href="/" className="mb-10 flex items-center justify-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-2xl text-[#d9bb83]">
            ✦
          </div>
          <div>
            <p className="text-xl font-black tracking-wide">GAMING HUB</p>
            <p className="text-[9px] tracking-[0.3em] text-[#c6a66b]" dir="ltr">
              PLAY. CONNECT. COMPETE.
            </p>
          </div>
        </Link>

        <section className="rounded-3xl border border-white/[0.08] bg-[#151516] p-7 shadow-2xl shadow-black/30 sm:p-9">
          <p
            className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]"
            dir="ltr"
          >
            {t("eyebrow")}
          </p>

          <h1 className="mt-3 text-3xl font-black">
            {t("title")}
          </h1>

          <p className="mt-3 text-sm leading-7 text-[#99958c]">
            {t("description")}
          </p>

          {success ? (
            <div className="mt-7 rounded-xl border border-[#c6a66b]/20 bg-[#c6a66b]/10 p-5">
              <p className="font-bold text-[#dfc18a]">
                {t("successTitle")}
              </p>
              <p className="mt-2 text-sm leading-7 text-[#d9d2c5]">
                {t("successDescription")}
              </p>
              <Link
                href="/login"
                className="mt-5 block w-full rounded-xl bg-[#c6a66b] px-5 py-4 text-center font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
              >
                {t("goToLogin")}
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
                >
                  {t("password")}
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={10}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t("passwordPlaceholder")}
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-left text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
                />
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
                >
                  {t("confirmPassword")}
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={10}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(event.target.value)
                  }
                  placeholder={t("confirmPasswordPlaceholder")}
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-left text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
                />
              </div>

              <p className="text-xs leading-6 text-[#99958c]">
                {t("passwordRules")}
              </p>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !token}
                className="w-full rounded-xl bg-[#c6a66b] px-5 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? t("loading") : t("submit")}
              </button>
            </form>
          )}
        </section>

        <p className="mt-7 text-center text-xs text-[#66615a]" dir="ltr">
          GAMING HUB © 2026
        </p>
      </div>
    </main>
  );
}
