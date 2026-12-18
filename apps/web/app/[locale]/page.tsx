
"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../lib/api-fetch";
import { Link, useRouter } from "../../i18n/navigation";
import {
  Gamepad2,
  Pencil,
  Brain,
  Trophy,
  ArrowLeft,
  Sparkles,
} from "lucide-react";
import Header from "../../components/layout/Header";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type User = {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
};

type Guest = {
  id: string;
  displayName: string;
  expiresAt: string;
  createdAt: string;
};

export default function Home() {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("Common");
  const tHome = useTranslations("Home");

  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState<Guest | null>(null);
  const [loading, setLoading] = useState(true);

  const isLoggedIn = Boolean(user || guest);
  const displayName = user?.displayName || guest?.displayName;

  const games = [
    {
      number: "01",
      name: tHome("gameList.drawGuess.name"),
      english: "DRAW & GUESS",
      description: tHome("gameList.drawGuess.description"),
      icon: Pencil,
      available: true,
      accent: "from-[#c6a66b]/20 to-transparent",
    },
    {
      number: "02",
      name: tHome("gameList.quizBattle.name"),
      english: "QUIZ BATTLE",
      description: tHome("gameList.quizBattle.description"),
      icon: Brain,
      available: false,
      accent: "from-[#c6a66b]/15 to-transparent",
    },
    {
      number: "03",
      name: tHome("gameList.snakeArena.name"),
      english: "SNAKE ARENA",
      description: tHome("gameList.snakeArena.description"),
      icon: Gamepad2,
      available: false,
      accent: "from-[#c6a66b]/15 to-transparent",
    },
  ];

  async function handleLogout() {
    try {
      const endpoint = user ? "/auth/logout" : "/guests/me";

      const response = await apiFetch(locale, `${API_URL}${endpoint}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(tHome("messages.logoutError"));
      }

      setUser(null);
      setGuest(null);
      router.replace("/");
    } catch {
      alert(tHome("messages.logoutAlert"));
    }
  }

  useEffect(() => {
    async function checkSessions() {
      try {
        const authResponse = await apiFetch(locale, `${API_URL}/auth/me`, {
          credentials: "include",
        });

        if (authResponse.ok) {
          const data = await authResponse.json();
          setUser(data.user);
          return;
        }

        const guestResponse = await apiFetch(locale, `${API_URL}/guests/me`, {
          credentials: "include",
        });

        if (guestResponse.ok) {
          const data = await guestResponse.json();
          setGuest(data.guest);
        }
      } catch {
        // ظٹظ…ظƒظ† ظ„ظ„ط²ط§ط¦ط± طھطµظپط­ ط§ظ„طµظپط­ط© ط­طھظ‰ ظ„ظˆ طھط¹ط°ط± ط§ظ„ط§طھطµط§ظ„ ط¨ط§ظ„ط®ط§ط¯ظ….
      } finally {
        setLoading(false);
      }
    }

    checkSessions();
  }, [locale]);

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="min-h-screen overflow-hidden bg-[#0c0c0d] text-[#f4f0e8]"
    >
      <Header
        user={user}
        guest={guest}
        loading={loading}
        onLogout={handleLogout}
        labels={{
          home: t("home"),
          games: t("games"),
          store: t("store"),
          profile: t("profile"),
          login: t("login"),
          register: t("register"),
          logout: t("logout"),
          guest: t("guest"),
          loading: t("loading"),
        }}
      />

      <Container size="xl" className="pb-16">
        <section
          id="home"
          className="relative grid min-h-[540px] items-center gap-10 border-b border-white/[0.07] py-16 md:grid-cols-2 md:gap-14 md:py-24"
        >
          <div className="pointer-events-none absolute -start-40 top-10 h-96 w-96 rounded-full bg-[#c6a66b]/[0.07] blur-[120px]" />

          <div className="relative z-10">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#c6a66b]/25 bg-[#c6a66b]/[0.06] px-4 py-2">
              <Sparkles size={14} className="text-[#d9bb83]" />
              <span className="text-[11px] font-bold tracking-[0.18em] text-[#d9bb83]">
                {tHome("hero.badge")}
              </span>
            </div>

            <h1 className="text-4xl font-black leading-[1.35] tracking-tight md:text-5xl lg:text-6xl">
              {loading
                ? tHome("hero.welcomeLoading")
                : displayName
                  ? tHome("hero.welcomeUser", { name: displayName })
                  : tHome("hero.welcomeGuest")}

              <span className="mt-2 block text-[#c6a66b]">
                {tHome("hero.tagline")}
              </span>
            </h1>

            <p className="mt-6 max-w-lg text-sm leading-8 text-[#99958c] md:text-base">
              {tHome(
                isLoggedIn
                  ? "hero.description"
                  : "hero.description"
              )}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              {loading ? (
                <div className="h-12 w-36 animate-pulse rounded-xl bg-white/10" />
              ) : (
                <Button size="lg" onClick={() => router.push("/play")}>
                  {isLoggedIn
                    ? tHome("hero.actions.explore")
                    : tHome("hero.actions.join")}
                  <ArrowLeft size={17} />
                </Button>
              )}

              {!loading && !isLoggedIn && (
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center rounded-xl border border-white/10 px-7 py-4 text-sm font-bold text-[#e5dfd3] transition hover:border-[#c6a66b]/50 hover:bg-white/[0.04]"
                >
                  {tHome("hero.createAccount")}
                </Link>
              )}
            </div>

            {!loading && !isLoggedIn && (
              <p className="mt-4 text-xs text-[#77736c]">
                {tHome("hero.guestDescription")}
              </p>
            )}
          </div>

          <div className="relative mx-auto w-full max-w-[460px]">
            <div className="absolute -inset-5 rounded-[2rem] bg-[#c6a66b]/[0.06] blur-2xl" />

            <div className="relative overflow-hidden rounded-[2rem] border border-[#c6a66b]/20 bg-gradient-to-br from-[#211d17] via-[#171615] to-[#101011] p-6 shadow-2xl md:p-8">
              <div className="absolute -end-20 -top-20 h-64 w-64 rounded-full border border-[#c6a66b]/10" />
              <div className="absolute -end-10 -top-10 h-44 w-44 rounded-full border border-[#c6a66b]/10" />
              <div className="absolute -bottom-24 -start-20 h-64 w-64 rounded-full bg-[#c6a66b]/[0.06] blur-3xl" />

              <div className="relative flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-[0.2em] text-[#c6a66b]">
                  GAMING HUB
                </span>
                <span className="rounded-full border border-[#c6a66b]/20 bg-[#c6a66b]/[0.07] px-3 py-1 text-[10px] text-[#d9bb83]">
                  {tHome("showcase.badge")}
                </span>
              </div>

              <div className="relative flex min-h-[300px] flex-col items-center justify-center py-8">
                <div className="relative flex h-52 w-52 items-center justify-center rounded-full border border-[#c6a66b]/20 bg-gradient-to-br from-[#c6a66b]/[0.12] to-transparent shadow-[0_0_80px_rgba(198,166,107,0.08)]">
                  <div className="absolute inset-4 rounded-full border border-dashed border-[#c6a66b]/20" />

                  <div className="flex h-32 w-32 items-center justify-center rounded-[2rem] border border-[#c6a66b]/30 bg-[#151413] shadow-xl">
                    <Gamepad2
                      size={76}
                      strokeWidth={1.2}
                      className="text-[#d9bb83]"
                    />
                  </div>

                  <div className="absolute -end-2 top-8 rounded-xl border border-[#c6a66b]/25 bg-[#171615] p-3 shadow-lg">
                    <Trophy size={21} className="text-[#d9bb83]" />
                  </div>

                  <div className="absolute -start-3 bottom-8 rounded-xl border border-[#c6a66b]/25 bg-[#171615] p-3 shadow-lg">
                    <Sparkles size={20} className="text-[#d9bb83]" />
                  </div>
                </div>

                <h2 className="mt-7 text-xl font-black tracking-wide text-[#f4f0e8]">
                  PLAY. CONNECT. COMPETE.
                </h2>

                <p className="mt-2 text-center text-xs text-[#99958c]">
                  {tHome("showcase.description")}
                </p>
              </div>

              <div className="relative flex items-center justify-between border-t border-white/[0.08] pt-5">
                <div>
                  <p className="text-xs font-bold text-[#e5dfd3]">
                    {tHome("showcase.ready")}
                  </p>
                  <p className="mt-1 text-[10px] text-[#77736c]">
                    {tHome("showcase.prompt")}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => router.push("/play")}
                  aria-label={tHome("showcase.ariaPlay")}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-[#d9bb83] transition hover:bg-[#c6a66b]/20"
                >
                  <ArrowLeft size={18} />
                </button>
              </div>
            </div>
          </div>
        </section>

        <section id="games" className="py-16 md:py-20">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-[0.22em] text-[#c6a66b]">
                {tHome("games.eyebrow")}
              </p>

              <h2 className="mt-3 text-2xl font-black md:text-3xl">
                {tHome("games.title")}
              </h2>

              <p className="mt-2 text-sm text-[#99958c]">
                {tHome("games.description")}
              </p>
            </div>

            <Link
              href="/play"
              className="group inline-flex items-center gap-2 text-sm font-bold text-[#d9bb83] transition hover:text-[#f0d49d]"
            >
              {tHome("games.all")}
              <ArrowLeft
                size={16}
                className="transition group-hover:-translate-x-1"
              />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {games.map((game) => {
              const Icon = game.icon;

              return (
                <article
                  key={game.number}
                  className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#151516] p-5 transition duration-300 hover:-translate-y-1 hover:border-[#c6a66b]/40 hover:shadow-[0_15px_45px_rgba(0,0,0,0.25)] md:p-6"
                >
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${game.accent} opacity-70`}
                  />

                  <div className="relative">
                    <div className="mb-7 flex items-center justify-between">
                      <span className="text-[10px] font-bold tracking-[0.2em] text-[#c6a66b]">
                        {game.english}
                      </span>

                      <span className="text-xs font-semibold text-[#77736c]">
                        {game.number}
                      </span>
                    </div>

                    <div className="mb-7 flex h-36 items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#0c0c0d]/80">
                      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-[#c6a66b]/20 bg-[#c6a66b]/[0.07] transition duration-300 group-hover:scale-110 group-hover:border-[#c6a66b]/40">
                        <Icon
                          size={42}
                          strokeWidth={1.3}
                          className="text-[#d9bb83]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-lg font-black text-[#f4f0e8]">
                        {game.name}
                      </h3>

                      {game.available ? (
                        <span className="rounded-full border border-emerald-500/20 bg-emerald-500/[0.08] px-3 py-1 text-[10px] font-bold text-emerald-400">
                          {tHome("games.available")}
                        </span>
                      ) : (
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold text-[#99958c]">
                          {tHome("games.comingSoon")}
                        </span>
                      )}
                    </div>

                    <p className="mt-3 min-h-[52px] text-sm leading-7 text-[#99958c]">
                      {game.description}
                    </p>

                    <div className="mt-6 border-t border-white/[0.07] pt-4">
                      {game.available ? (
                        <Link
                          href="/play"
                          className="flex items-center justify-between text-sm font-bold text-[#d9bb83] transition hover:text-[#f0d49d]"
                        >
                          <span>{tHome("games.playNow")}</span>
                          <ArrowLeft size={17} />
                        </Link>
                      ) : (
                        <span className="text-xs font-semibold text-[#77736c]">
                          {tHome("games.unavailable")}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </Container>

      <footer className="border-t border-white/[0.07] py-7">
        <Container size="xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm font-black tracking-wide text-[#d9bb83]">
              GAMING HUB
            </p>

            <p className="text-xs text-[#77736c]">
              {tHome("footer.tagline")}
            </p>

            <p className="text-xs text-[#77736c]" dir="ltr">
              آ© 2026
            </p>
          </div>
        </Container>
      </footer>
    </main>
  );
}
