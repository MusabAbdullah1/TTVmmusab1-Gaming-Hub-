"use client";

import { useState } from "react";
import { Link } from "../../i18n/navigation";
import LanguageSwitcher from "./LanguageSwitcher";

type HeaderProps = {
  user: {
    displayName: string;
    avatarUrl: string | null;
  } | null;
  guest: {
    displayName: string;
  } | null;
  loading: boolean;
  onLogout: () => void;
  labels: {
    home: string;
    games: string;
    store: string;
    profile: string;
    logout: string;
    login: string;
    register: string;
    guest: string;
    loading: string;
  };
};

export default function Header({
  user,
  guest,
  loading,
  onLogout,
  labels,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isLoggedIn = Boolean(user || guest);
  const displayName = user?.displayName || guest?.displayName || "";

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0c0c0d]/90 backdrop-blur-xl">
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 md:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-2xl text-[#d9bb83]">
            ✦
          </div>
          <div>
            <p className="text-lg font-black tracking-wide">GAMING HUB</p>
            <p className="text-[9px] tracking-[0.3em] text-[#c6a66b]">
              PLAY · CONNECT · COMPETE
            </p>
          </div>
        </Link>

        <div className="hidden items-center gap-8 text-sm text-[#aaa69d] md:flex">
          <Link href="/" className="transition hover:text-[#d9bb83]">
            {labels.home}
          </Link>
          <Link href="/play" className="transition hover:text-[#d9bb83]">
            {labels.games}
          </Link>
          <Link href="/store" className="transition hover:text-[#d9bb83]">
            {labels.store}
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />

          {loading ? (
            <div className="h-10 w-24 animate-pulse rounded-xl bg-white/10" />
          ) : isLoggedIn ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                aria-expanded={menuOpen}
                className="flex items-center gap-2 rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 px-3 py-2.5 text-sm font-bold text-[#d9bb83] transition hover:bg-[#c6a66b]/20"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt=""
                    className="h-7 w-7 rounded-full object-cover"
                  />
                ) : (
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-[#c6a66b]/20">
                    {displayName.charAt(0) || "?"}
                  </span>
                )}

                <span className="max-w-24 truncate">{displayName}</span>
                <span
                  className="inline-block h-2 w-2 border-b-2 border-r-2 border-[#d9bb83] transition-transform duration-200"
                  style={{
                    transform: menuOpen ? "rotate(225deg)" : "rotate(45deg)",
                  }}
                />
              </button>

              {menuOpen && (
                <div className="absolute end-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#19191b] p-2 shadow-2xl">
                  {user && (
                    <Link
                      href="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-lg px-4 py-3 text-sm text-[#e5dfd3] transition hover:bg-white/[0.06] hover:text-[#d9bb83]"
                    >
                      {labels.profile}
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full rounded-lg px-4 py-3 text-start text-sm text-red-300 transition hover:bg-red-500/10"
                  >
                    {labels.logout}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden rounded-xl border border-white/10 px-4 py-2.5 text-sm font-bold transition hover:border-[#c6a66b]/50 sm:block"
              >
                {labels.login}
              </Link>
              <Link
                href="/register"
                className="rounded-xl bg-[#c6a66b] px-4 py-2.5 text-sm font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
              >
                {labels.register}
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
