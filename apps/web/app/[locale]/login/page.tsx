
"use client";

import { useState, FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";
import { Link, useRouter } from "../../../i18n/navigation";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const providers = [
  { id: "google", name: "Google", icon: "G" },
  { id: "twitch", name: "Twitch", icon: "T" },
  { id: "kick", name: "Kick", icon: "K" },
  { id: "tiktok", name: "TikTok", icon: "♪" },
];

export default function LoginPage() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("Login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await apiFetch(locale, `${API_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || t("loginError"));
      }

      router.replace("/");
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

  async function handleSocialLogin(provider: string) {
    setError("");
    setSocialLoading(provider);

    try {
      const response = await apiFetch(locale, 
        `${API_URL}/auth/oauth/${provider}/login`,
        {
          method: "POST",
          credentials: "include",
        },
      );

      const data = await response.json();

      if (!response.ok || !data.url) {
        throw new Error(data.message || t("socialError"));
      }

      window.location.href = data.url;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("unexpectedError"),
      );
      setSocialLoading("");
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
            <p className="text-xl font-black tracking-wide">
              GAMING HUB
            </p>
            <p
              className="text-[9px] tracking-[0.3em] text-[#c6a66b]"
              dir="ltr"
            >
              PLAY. CONNECT. COMPETE.
            </p>
          </div>
        </Link>

        <section className="rounded-3xl border border-white/[0.08] bg-[#151516] p-7 shadow-2xl shadow-black/30 sm:p-9">
          <div className="mb-8">
            <p className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]">
              {t("eyebrow")}
            </p>

            <h1 className="mt-3 text-3xl font-black">
              {t("title")}
            </h1>

            <p className="mt-3 text-sm leading-7 text-[#99958c]">
              {t("description")}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {providers.map((provider) => (
              <button
                key={provider.id}
                type="button"
                disabled={!!socialLoading || loading}
                onClick={() => handleSocialLogin(provider.id)}
                className="flex items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#0c0c0d] px-3 py-3.5 text-sm font-semibold transition hover:border-[#c6a66b]/50 hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="text-lg font-black text-[#d9bb83]">
                  {socialLoading === provider.id
                    ? "..."
                    : provider.icon}
                </span>

                {socialLoading === provider.id
                  ? t("socialLoading")
                  : provider.name}
              </button>
            ))}
          </div>

          <div className="my-7 flex items-center gap-4">
            <div className="h-px flex-1 bg-white/[0.08]" />

            <span className="text-xs text-[#777168]">
              {t("orEmail")}
            </span>

            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
              >
                {t("email")}
              </label>

              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-left text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
                dir="ltr"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
              >
                {t("password")}
              </label>

              <Link
                href="/forgot-password"
                className="mb-3 block text-sm font-semibold text-[#c6a66b] transition hover:text-[#dfc18a]"
              >
                {t("forgotPassword")}
              </Link>

              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={t("passwordPlaceholder")}
                className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
                dir="ltr"
              />
            </div>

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
              disabled={loading || !!socialLoading}
              className="w-full rounded-xl bg-[#c6a66b] px-5 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? t("loading") : t("submit")}
            </button>
          </form>

          <div className="mt-7 border-t border-white/[0.07] pt-6 text-center">
            <p className="text-sm text-[#99958c]">
              {t("noAccount")}{" "}
              <Link
                href="/register"
                className="font-bold text-[#d9bb83] transition hover:text-[#f0d49d]"
              >
                {t("createAccount")}
              </Link>
            </p>
          </div>
        </section>

        <p
          className="mt-7 text-center text-xs text-[#66615a]"
          dir="ltr"
        >
          GAMING HUB © 2026
        </p>
      </div>
    </main>
  );
}
