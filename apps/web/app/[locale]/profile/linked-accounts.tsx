
"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Provider = "GOOGLE" | "TWITCH" | "KICK" | "TIKTOK";

type Identity = {
  id: string;
  provider: Provider | "EMAIL";
  username: string | null;
  linkedAt: string;
  hasPassword: boolean;
};

type IdentityResponse = {
  email: string | null;
  emailVerified: boolean;
  identities: Identity[];
  providers: Record<Provider, boolean>;
};

const providerInfo: Record<
  Provider,
  {
    name: string;
    descriptionKey:
      | "googleDescription"
      | "twitchDescription"
      | "kickDescription"
      | "tiktokDescription";
    icon: string;
    color: string;
  }
> = {
  GOOGLE: {
    name: "Google",
    descriptionKey: "googleDescription",
    icon: "G",
    color: "#4285F4",
  },
  TWITCH: {
    name: "Twitch",
    descriptionKey: "twitchDescription",
    icon: "T",
    color: "#9146FF",
  },
  KICK: {
    name: "Kick",
    descriptionKey: "kickDescription",
    icon: "K",
    color: "#53FC18",
  },
  TIKTOK: {
    name: "TikTok",
    descriptionKey: "tiktokDescription",
    icon: "♪",
    color: "#FE2C55",
  },
};

const providers: Provider[] = [
  "GOOGLE",
  "TWITCH",
  "KICK",
  "TIKTOK",
];

export default function LinkedAccounts() {
  const locale = useLocale();
  const t = useTranslations("LinkedAccounts");

  const [data, setData] = useState<IdentityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadIdentities = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await apiFetch(locale, `${API_URL}/auth/identities`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? t("sessionExpired")
            : t("loadError"),
        );
      }

      const result: IdentityResponse = await response.json();
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("unexpectedError"),
      );
    } finally {
      setLoading(false);
    }
  }, [t, locale]);

  useEffect(() => {
    loadIdentities();
  }, [loadIdentities]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthStatus = params.get("oauth");

    if (oauthStatus === "success") {
      setNotice(t("linkSuccess"));
      window.history.replaceState({}, "", window.location.pathname);
      loadIdentities();
    }

    if (oauthStatus === "error") {
      setError(t("linkError"));
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [loadIdentities, t]);

  const getIdentity = (provider: Provider) =>
    data?.identities.find(
      (identity) => identity.provider === provider,
    );

  const handleLink = async (provider: Provider) => {
    setBusyProvider(provider);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(locale, 
        `${API_URL}/auth/identities/${provider.toLowerCase()}/start`,
        {
          method: "POST",
          credentials: "include",
        },
      );

      const result = await response.json();

      if (!response.ok || !result.url) {
        throw new Error(result.message || t("linkStartError"));
      }

      window.location.assign(result.url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("linkUnexpectedError"),
      );
      setBusyProvider(null);
    }
  };

  const handleUnlink = async (provider: Provider) => {
    const confirmed = window.confirm(
      t("unlinkConfirm", {
        name: providerInfo[provider].name,
      }),
    );

    if (!confirmed) return;

    setBusyProvider(provider);
    setError("");
    setNotice("");

    try {
      const response = await apiFetch(locale, 
        `${API_URL}/auth/identities/${provider.toLowerCase()}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.message || t("unlinkError"));
      }

      setNotice(t("unlinkSuccess"));
      await loadIdentities();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("unlinkUnexpectedError"),
      );
    } finally {
      setBusyProvider(null);
    }
  };

  if (loading) {
    return (
      <div
        dir={locale === "ar" ? "rtl" : "ltr"}
        className="rounded-2xl border border-white/10 bg-[#171717] p-8 text-center text-sm text-white/50"
      >
        {t("loading")}
      </div>
    );
  }

  return (
    <div
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="space-y-6"
    >
      <div>
        <div className="text-xs font-semibold tracking-wider text-[#c6a66b]">
          {t("eyebrow")}
        </div>

        <h2 className="mt-2 text-2xl font-bold text-white">
          {t("title")}
        </h2>

        <p className="mt-2 text-sm leading-7 text-white/45">
          {t("description")}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {notice}
        </div>
      )}

      <section className="rounded-2xl border border-white/10 bg-[#171717] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">
              {t("email")}
            </h3>
            <p className="mt-1 text-xs text-white/40">
              {t("primaryMethod")}
            </p>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs ${
              data?.emailVerified
                ? "bg-emerald-500/10 text-emerald-400"
                : "bg-amber-500/10 text-amber-400"
            }`}
          >
            {data?.emailVerified
              ? t("verified")
              : t("unverified")}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/[0.035] p-4">
          <div className="min-w-0">
            <div className="truncate text-sm text-white">
              {data?.email || t("noEmail")}
            </div>

            <div className="mt-1 text-xs text-white/35">
              {data?.identities.some(
                (identity) =>
                  identity.provider === "EMAIL" &&
                  identity.hasPassword,
              )
                ? t("passwordEnabled")
                : t("noPassword")}
            </div>
          </div>

          <span className="text-xs text-white/40">
            {t("linked")}
          </span>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h3 className="font-semibold text-white">
            {t("socialAccounts")}
          </h3>

          <p className="mt-1 text-xs text-white/40">
            {t("socialDescription")}
          </p>
        </div>

        <div className="space-y-3">
          {providers.map((provider) => {
            const info = providerInfo[provider];
            const identity = getIdentity(provider);
            const configured =
              data?.providers?.[provider] ?? false;
            const busy = busyProvider === provider;

            return (
              <div
                key={provider}
                className="rounded-2xl border border-white/10 bg-[#171717] p-4 transition hover:border-[#c6a66b]/30 sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-black"
                      style={{
                        color: info.color,
                        backgroundColor: `${info.color}15`,
                      }}
                    >
                      {info.icon}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-semibold text-white">
                          {info.name}
                        </h4>

                        {identity && (
                          <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-400">
                            {t("linked")}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs leading-6 text-white/40">
                        {identity?.username
                          ? `@${identity.username}`
                          : t(info.descriptionKey)}
                      </p>

                      {!identity && !configured && (
                        <p className="mt-1 text-[11px] text-amber-400/80">
                          {t("oauthSetup")}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {identity ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleUnlink(provider)}
                        className="rounded-xl border border-red-500/20 px-4 py-2.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? t("processing") : t("unlink")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!configured || busy || !!busyProvider}
                        onClick={() => handleLink(provider)}
                        className="rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 px-5 py-2.5 text-xs font-semibold text-[#d7bb83] transition hover:bg-[#c6a66b]/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busy ? t("redirecting") : t("link")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={loadIdentities}
          className="rounded-xl border border-white/10 px-4 py-2.5 text-xs text-white/60 transition hover:border-[#c6a66b]/40 hover:text-white"
        >
          {t("refresh")}
        </button>
      </div>
    </div>
  );
}
