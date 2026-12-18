
"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";
import { LayoutDashboard, UserRound, Link2, ChartNoAxesCombined, Trophy, Activity, UsersRound, Shield, Settings, PanelLeftOpen, PanelLeftClose, X, Gamepad2, Menu, ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { Link } from "../../../i18n/navigation";
import ProfileEditor, { ProfileEditorUser } from "./profile-editor";
import LinkedAccounts from "./linked-accounts";
import StatisticsDashboard from "./StatisticsDashboard";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type User = ProfileEditorUser;

const sections = [
  { id: "overview", labelKey: "sections.overview", icon: LayoutDashboard },
  { id: "profile", labelKey: "sections.profile", icon: UserRound },
  { id: "accounts", labelKey: "sections.accounts", icon: Link2 },
  { id: "statistics", labelKey: "sections.statistics", icon: ChartNoAxesCombined },
  { id: "achievements", labelKey: "sections.achievements", icon: Trophy },
  { id: "activity", labelKey: "sections.activity", icon: Activity },
  { id: "friends", labelKey: "sections.friends", icon: UsersRound },
  { id: "privacy", labelKey: "sections.privacy", icon: Shield },
  { id: "settings", labelKey: "sections.settings", icon: Settings },
];

export default function ProfilePage() {
  const t = useTranslations("Profile");
  const locale = useLocale();
  const [activeSection, setActiveSection] = useState("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      try {
        const response = await apiFetch(locale, `${API_URL}/auth/me`, {
          credentials: "include",
        });

        if (response.ok) {
          const data = await response.json();
          setUser(data.user);
        }
      } catch (error) {
        console.error("Profile loading error:", error);
      } finally {
        setLoading(false);
      }
    }

    loadUser();
  }, [locale]);

  const currentSection = sections.find(
    (section) => section.id === activeSection,
  );

  function selectSection(id: string) {
    setActiveSection(id);
    setMobileMenu(false);
  }

  function handleUserUpdated(updatedUser: User) {
    setUser(updatedUser);
  }

  return (
    <main dir={locale === "ar" ? "rtl" : "ltr"} className="min-h-screen bg-[#111214] text-white">
      <div className="flex min-h-screen">
        {/* Mobile overlay */}
        {mobileMenu && (
          <button
            aria-label={t("navigation.closeMenu")}
            onClick={() => setMobileMenu(false)}
            className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          />
        )}

        {/* Sidebar */}
        <aside
          className={`
            fixed right-0 top-0 z-50 flex h-screen flex-col
            border-l border-white/[0.07] bg-[#18191c]
            transition-all duration-300
            lg:sticky lg:z-20
            ${collapsed ? "w-[82px]" : "w-[270px]"}
            ${mobileMenu ? "translate-x-0" : "translate-x-full lg:translate-x-0"}
          `}
        >
          {/* Brand */}
          <div className="flex h-[82px] items-center justify-between border-b border-white/[0.07] px-5">
            {!collapsed && (
              <div>
                <h1 className="text-xl font-black tracking-wider text-[#d9bb83]">
                  GAMING HUB
                </h1>
                <p className="mt-1 text-[10px] tracking-[3px] text-gray-500">
                  ACCOUNT CENTER
                </p>
              </div>
            )}

            <button
              onClick={() => setCollapsed(!collapsed)}
              className="hidden h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-gray-400 transition hover:bg-white/10 hover:text-white lg:flex"
              title={collapsed ? t("navigation.expandMenu") : t("navigation.collapseMenu")}
            >
              {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>

            <button
              onClick={() => setMobileMenu(false)}
              className="rounded-lg p-2 text-gray-400 hover:bg-white/10 lg:hidden"
            >
              <X size={20} strokeWidth={2} />
            </button>
          </div>

          {/* Account summary */}
          <div className="border-b border-white/[0.07] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#c6a66b]/50 bg-[#c6a66b]/10 text-lg font-bold text-[#d9bb83]">
                {user?.avatarUrl ? (
                  <img
                    src={
                      user.avatarUrl.startsWith("http")
                        ? user.avatarUrl
                        : `${API_URL}${user.avatarUrl}`
                    }
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  user?.displayName?.charAt(0) || "?"
                )}
              </div>

              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">
                    {loading
                      ? t("account.loading")
                      : user?.displayName || t("account.memberFallback")}
                  </p>
                  <p className="mt-1 truncate text-xs text-gray-500" dir="ltr">
                    {user?.username
                      ? `@${user.username}`
                      : "GAMING HUB MEMBER"}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            {!collapsed && (
              <p className="mb-3 px-3 pt-2 text-[10px] font-bold tracking-widest text-gray-500">
                {t("navigation.accountManagement")}
              </p>
            )}

            {sections.map((section) => {
              const active = activeSection === section.id;

              return (
                <button
                  key={section.id}
                  onClick={() => selectSection(section.id)}
                  title={collapsed ? t(section.labelKey) : undefined}
                  className={`
                    group flex w-full items-center gap-3 rounded-xl
                    px-3 py-3 text-start transition-all
                    ${
                      active
                        ? "border border-[#c6a66b]/20 bg-[#c6a66b]/10 text-[#e1c48e]"
                        : "border border-transparent text-gray-400 hover:bg-white/[0.05] hover:text-white"
                    }
                  `}
                >
                  <span
                    className={`
                      flex h-9 w-9 shrink-0 items-center justify-center
                      rounded-lg text-xl
                      ${
                        active
                          ? "bg-[#c6a66b]/15 text-[#e1c48e]"
                          : "text-gray-500 group-hover:text-white"
                      }
                    `}
                  >
                    <section.icon size={20} strokeWidth={2} />
                  </span>

                  {!collapsed && (
                    <span className="text-sm font-semibold">
                      {t(section.labelKey)}
                    </span>
                  )}

                  {!collapsed && active && (
                    <span className="mr-auto h-1.5 w-1.5 rounded-full bg-[#d9bb83]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Sidebar footer */}
          <div className="border-t border-white/[0.07] p-4">
            <Link
              href="/play"
              className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-gray-400 transition hover:bg-white/5 hover:text-white"
            >
              <span className="text-xl"><Gamepad2 size={20} strokeWidth={2} /></span>
              {!collapsed && <span>{t("navigation.backToGames")}</span>}
            </Link>
          </div>
        </aside>

        {/* Main area */}
        <div className="min-w-0 flex-1">
          {/* Topbar */}
          <header className="sticky top-0 z-30 flex h-[82px] items-center justify-between border-b border-white/[0.07] bg-[#111214]/90 px-5 backdrop-blur-xl sm:px-8">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenu(true)}
                className="rounded-xl border border-white/10 px-3 py-2 text-gray-300 lg:hidden"
              >
                <Menu size={20} strokeWidth={2} />
              </button>

              <div>
                <p className="text-xs text-gray-500">{t("navigation.accountCenter")}</p>
                <h2 className="mt-1 font-bold">
                  {currentSection ? t(currentSection.labelKey) : ""}
                </h2>
              </div>
            </div>

            <Link
              href="/"
              className="rounded-xl border border-white/10 px-4 py-2 text-xs text-gray-400 transition hover:border-[#c6a66b]/40 hover:text-[#d9bb83]"
            >
              {t("navigation.home")}
            </Link>
          </header>

          {/* Content */}
          <div className="mx-auto max-w-[1250px] p-5 sm:p-8">
            {activeSection === "overview" && (
              <Overview
                user={user}
                loading={loading}
                onNavigate={selectSection}
              />
            )}

            {activeSection === "profile" && (
              loading ? (
                <div className="rounded-2xl border border-white/10 bg-[#191a1d] p-10 text-center text-gray-400">
                  {t("account.loadProfile")}
                </div>
              ) : user ? (
                <ProfileEditor
                  user={user}
                  onUserUpdated={handleUserUpdated}
                  onCancel={() => selectSection("overview")}
                />
              ) : (
                <div className="rounded-2xl border border-white/10 bg-[#191a1d] p-10 text-center">
                  <h2 className="text-xl font-bold">
                    {t("account.loadFailed")}
                  </h2>
                  <p className="mt-3 text-sm text-gray-400">
                    {t("account.loginAgain")}
                  </p>
                </div>
              )
            )}

            {activeSection === "accounts" && <LinkedAccounts />}

            {activeSection === "statistics" && <StatisticsDashboard user={user} />}

            {activeSection !== "overview" &&
              activeSection !== "profile" &&
              activeSection !== "accounts" &&
              activeSection !== "statistics" && (
                <SectionPlaceholder
                  section={currentSection ? t(currentSection.labelKey) : ""}
                  description={t(`descriptions.${activeSection}`)}
                />
              )}
          </div>
        </div>
      </div>
    </main>
  );
}

function Overview({
  user,
  loading,
  onNavigate,
}: {
  user: User | null;
  loading: boolean;
  onNavigate: (id: string) => void;
}) {
  const t = useTranslations("Profile");
  const locale = useLocale();
  const avatarUrl = user?.avatarUrl
    ? user.avatarUrl.startsWith("http")
      ? user.avatarUrl
      : `${API_URL}${user.avatarUrl}`
    : null;

  const coverUrl = user?.coverUrl
    ? user.coverUrl.startsWith("http")
      ? user.coverUrl
      : `${API_URL}${user.coverUrl}`
    : null;

  return (
    <div className="space-y-8">
      {/* Welcome */}
      <div>
        <p className="text-sm text-[#c6a66b]">
          GAMING HUB / ACCOUNT
        </p>
        <h1 className="mt-3 text-3xl font-black sm:text-4xl">
          {t("overview.title")}
        </h1>
        <p className="mt-3 text-sm leading-7 text-gray-500">
          {t("overview.description")}
        </p>
      </div>

      {/* Profile banner */}
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#191a1d]">
        <div
          className="relative h-48 bg-gradient-to-l from-[#80653d] via-[#493c2b] to-[#24201b] bg-cover bg-center sm:h-56"
          style={
            coverUrl
              ? { backgroundImage: `url("${coverUrl}")` }
              : undefined
          }
        >
          <div className="absolute inset-0 bg-black/30" />
          <span className="absolute left-5 top-5 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[10px] tracking-widest text-white backdrop-blur">
            PLAYER PROFILE
          </span>
        </div>

        <div className="px-5 pb-6 sm:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {/* Avatar */}
            <div className="relative z-10 -mt-16 flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full border-[5px] border-[#191a1d] bg-[#493c2b] text-3xl font-black text-[#e1c48e] sm:-mt-20 sm:h-32 sm:w-32">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                user?.displayName?.charAt(0) || "?"
              )}
            </div>

            {/* Name and username */}
            <div className="min-w-0 flex-1 pt-3 sm:pt-3">
              <p className="text-xs text-[#c6a66b]">
                {user ? t("overview.registeredPlayer") : t("account.memberFallback")}
              </p>

              <h2 className="mt-1 truncate text-2xl font-black">
                {loading
                  ? t("account.loading")
                  : user?.displayName || t("overview.welcome")}
              </h2>

              <p className="mt-1 text-sm text-gray-500" dir="ltr">
                {user?.username ? `@${user.username}` : ""}
              </p>

              {user?.bio && (
                <p className="mt-3 max-w-2xl text-sm leading-7 text-gray-300">
                  {user.bio}
                </p>
              )}
            </div>

            {/* Edit button */}
            <button
              onClick={() => onNavigate("profile")}
              className="rounded-xl bg-[#c6a66b] px-5 py-3 text-sm font-bold text-[#171717] transition hover:bg-[#dfbd7c] sm:mt-5"
            >
              {t("overview.editProfile")}
            </button>
          </div>

          {user?.statusMessage && (
            <p className="mt-5 border-t border-white/10 pt-4 text-sm text-gray-400">
              {user.statusMessage}
            </p>
          )}
        </div>
      </section>

      {/* Quick access */}
      <section>
        <div className="mb-5">
          <h2 className="text-xl font-bold">{t("overview.quickAccess")}</h2>
          <p className="mt-2 text-sm text-gray-500">
            {t("overview.quickAccessDescription")}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sections.slice(1).map((section) => (
            <button
              key={section.id}
              onClick={() => onNavigate(section.id)}
              className="group flex min-h-[125px] items-center gap-4 rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5 text-start transition hover:-translate-y-1 hover:border-[#c6a66b]/40 hover:bg-[#1d1e21]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#c6a66b]/10 text-2xl text-[#d9bb83] transition group-hover:bg-[#c6a66b]/20">
                <section.icon size={20} strokeWidth={2} />
              </span>

              <div>
                <h3 className="font-bold">{t(section.labelKey)}</h3>
                <p className="mt-2 text-xs leading-5 text-gray-500">
                  {t(`descriptions.${section.id}`)}
                </p>
              </div>

              <span className="mr-auto text-gray-600 transition group-hover:text-[#d9bb83]">
                {locale === "ar" ? <ArrowLeft size={18} /> : <ArrowRight size={18} />}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Account information */}
      <section className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5 sm:p-7">
        <h2 className="font-bold">{t("overview.accountInformation")}</h2>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <p className="text-xs text-gray-500">{t("account.displayName")}</p>
            <p className="mt-2 text-sm font-semibold">
              {loading ? "..." : user?.displayName || t("account.notAvailable")}
            </p>
          </div>

          <div>
            <p className="text-xs text-gray-500">{t("account.username")}</p>
            <p className="mt-2 text-sm font-semibold" dir="ltr">
              {user?.username ? `@${user.username}` : t("account.notSet")}
            </p>
          </div>

          <div className="sm:col-span-2">
            <p className="text-xs text-gray-500">{t("account.email")}</p>
            <p className="mt-2 text-sm font-semibold" dir="ltr">
              {user?.email || t("account.notAvailable")}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function SectionPlaceholder({
  section,
  description,
}: {
  section: string;
  description: string;
}) {
  const t = useTranslations("Profile");
  return (
    <section className="flex min-h-[500px] flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-[#191a1d] px-6 py-16 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-[#c6a66b]/20 bg-[#c6a66b]/10 text-3xl text-[#d9bb83]">
        <Sparkles size={32} strokeWidth={1.8} />
      </div>

      <h1 className="mt-7 text-2xl font-black">{section}</h1>

      <p className="mt-3 max-w-md text-sm leading-7 text-gray-500">
        {description}
      </p>

      <div className="mt-7 rounded-full border border-[#c6a66b]/20 bg-[#c6a66b]/5 px-5 py-2 text-xs text-[#d9bb83]">
        {t("placeholder.ready")}
      </div>
    </section>
  );
}


