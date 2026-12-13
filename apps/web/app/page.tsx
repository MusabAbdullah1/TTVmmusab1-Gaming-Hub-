
"use client";

import { useEffect, useState } from "react";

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

const games = [
  {
    number: "01",
    name: "ارسم وخمّن",
    english: "DRAW & GUESS",
    description:
      "ارسم الكلمة السرية ودع أصدقاءك يحاولون اكتشافها قبل انتهاء الوقت.",
    icon: "✎",
    status: "متاحة الآن",
    available: true,
  },
  {
    number: "02",
    name: "تحدي المعلومات",
    english: "QUIZ BATTLE",
    description:
      "اختبر معلوماتك وتنافس مع أصدقائك في تحديات معرفية ممتعة.",
    icon: "◇",
    status: "قريباً",
    available: false,
  },
  {
    number: "03",
    name: "ساحة الثعبان",
    english: "SNAKE ARENA",
    description:
      "اجمع النقاط وكبّر ثعبانك ونافس اللاعبين في ساحة واحدة.",
    icon: "〰",
    status: "قريباً",
    available: false,
  },
];

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState<Guest | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

async function handleLogout() {
  try {
    const endpoint = user ? "/auth/logout" : "/guests/me";

    const response = await fetch(`${API_URL}${endpoint}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error("تعذر تسجيل الخروج");
    }

    setUser(null);
    setGuest(null);
    setMenuOpen(false);
    window.location.href = "/";
  } catch {
    alert("تعذر تسجيل الخروج، حاول مرة أخرى.");
  }
}

  useEffect(() => {
    async function checkSessions() {
      try {
        const authResponse = await fetch(`${API_URL}/auth/me`, {
          credentials: "include",
        });

        if (authResponse.ok) {
          const data = await authResponse.json();
          setUser(data.user);
          return;
        }

        const guestResponse = await fetch(`${API_URL}/guests/me`, {
          credentials: "include",
        });

        if (guestResponse.ok) {
          const data = await guestResponse.json();
          setGuest(data.guest);
        }
      } catch {
        // يمكن للزائر تصفح الصفحة حتى لو تعذر الاتصال بالخادم.
      } finally {
        setLoading(false);
      }
    }

    checkSessions();
  }, []);

  const isLoggedIn = !!user || !!guest;

  return (
    <main
      dir="rtl"
      className="min-h-screen overflow-hidden bg-[#0c0c0d] text-[#f4f0e8]"
    >
      {/* HEADER */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0c0c0d]/90 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 md:px-8">
          <a href="/" className="flex shrink-0 items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-2xl text-[#d9bb83]">
              ✦
            </div>
            <div>
              <p className="text-lg font-black tracking-wide">
                GAMING HUB
              </p>
              <p className="text-[9px] tracking-[0.3em] text-[#c6a66b]">
                PLAY · CONNECT · COMPETE
              </p>
            </div>
          </a>

          <div className="hidden items-center gap-8 text-sm text-[#aaa69d] md:flex">
            <a href="#home" className="transition hover:text-[#d9bb83]">
              الرئيسية
            </a>
            <a href="#games" className="transition hover:text-[#d9bb83]">
              الألعاب
            </a>
            <a href="#rooms" className="transition hover:text-[#d9bb83]">
              الغرف
            </a>
            <a href="#community" className="transition hover:text-[#d9bb83]">
              المجتمع
            </a>
          </div>

          <div className="flex items-center gap-2">
            {loading ? (
              <div className="h-10 w-24 animate-pulse rounded-xl bg-white/10" />
            ) : isLoggedIn ? (
              <div className="relative">
  <button
    type="button"
    onClick={() => setMenuOpen(!menuOpen)}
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
        {user?.displayName?.charAt(0) ||
          guest?.displayName?.charAt(0) ||
          "?"}
      </span>
    )}

    <span className="max-w-24 truncate">
      {user?.displayName || guest?.displayName}
    </span>

    <span
  className="inline-block h-2 w-2 border-b-2 border-r-2 border-[#d9bb83] transition-transform duration-200"
  style={{
    transform: menuOpen ? "rotate(225deg)" : "rotate(45deg)",
  }}
/>
  </button>

  {menuOpen && (
    <div className="absolute left-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#19191b] p-2 shadow-2xl">
      <a
        href="/profile"
        className="block rounded-lg px-4 py-3 text-sm text-[#e5dfd3] transition hover:bg-white/[0.06] hover:text-[#d9bb83]"
      >
        الملف التعريفي
      </a>

      <button
        type="button"
        onClick={handleLogout}
        className="w-full rounded-lg px-4 py-3 text-right text-sm text-red-300 transition hover:bg-red-500/10"
      >
        تسجيل الخروج
      </button>
    </div>
  )}
</div>
            ) : (
              <>
                <a
                  href="/login"
                  className="hidden rounded-xl border border-white/10 px-4 py-2.5 text-sm font-bold transition hover:border-[#c6a66b]/50 sm:block"
                >
                  تسجيل الدخول
                </a>
                <a
                  href="/register"
                  className="rounded-xl bg-[#c6a66b] px-4 py-2.5 text-sm font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
                >
                  إنشاء حساب
                </a>
              </>
            )}
          </div>
        </nav>
      </header>

      {/* HERO */}
      <section
        id="home"
        className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 md:grid-cols-2 md:px-8 md:py-28"
      >
        <div className="pointer-events-none absolute -right-40 top-0 h-96 w-96 rounded-full bg-[#c6a66b]/[0.07] blur-[120px]" />
        <div className="pointer-events-none absolute -left-40 bottom-0 h-96 w-96 rounded-full bg-[#c6a66b]/[0.04] blur-[120px]" />

        <div className="relative">
          <div className="mb-7 inline-flex items-center gap-3 rounded-full border border-[#c6a66b]/20 bg-[#c6a66b]/[0.06] px-4 py-2">
            <span className="h-2 w-2 rounded-full bg-[#c6a66b]" />
            <span className="text-xs font-semibold text-[#d9bb83]">
              عالم جديد من اللعب الجماعي
            </span>
          </div>

          <h1 className="text-5xl font-black leading-[1.4] tracking-tight md:text-7xl">
            {user
              ? `أهلاً ${user.displayName}`
              : guest
                ? `يا هلا ${guest.displayName}`
                : "اللعب أحلى"}
            <br />
            <span className="text-[#c6a66b]">
              {isLoggedIn ? "مستعد للعب؟" : "لما نلعب سوا."}
            </span>
          </h1>

          <p className="mt-7 max-w-lg text-base leading-9 text-[#99958c] md:text-lg">
            اجتمع مع أصدقائك، اكتشف ألعاباً جماعية، أنشئ غرفتك
            الخاصة، ونافس مجتمع اللاعبين في تجربة تفاعلية تجمعنا.
          </p>

          <div className="mt-9 flex flex-wrap gap-3">
            {loading ? (
              <div className="h-14 w-40 animate-pulse rounded-xl bg-white/10" />
            ) : isLoggedIn ? (
              <a
                href="#games"
                className="rounded-xl bg-[#c6a66b] px-8 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
              >
                اختر لعبتك ←
              </a>
            ) : (
              <>
                <a
                  href="/register"
                  className="rounded-xl bg-[#c6a66b] px-7 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
                >
                  إنشاء حساب جديد
                </a>
                <a
                  href="/play"
                  className="rounded-xl border border-white/10 px-7 py-4 font-bold text-[#e5dfd3] transition hover:border-[#c6a66b]/50 hover:bg-white/[0.03]"
                >
                  الدخول كضيف
                </a>
              </>
            )}
          </div>

          {!loading && !isLoggedIn && (
            <p className="mt-4 text-xs text-[#77736c]">
              تقدر تلعب كضيف بدون إنشاء حساب.
              ويمكنك إنشاء حساب لاحقاً للاحتفاظ بتقدمك.
            </p>
          )}

          <div className="mt-14 grid max-w-md grid-cols-3 gap-5 border-t border-white/[0.07] pt-7">
            <div>
              <p className="text-2xl font-black text-[#d9bb83]">01</p>
              <p className="mt-2 text-xs text-[#858078]">لعبة متاحة</p>
            </div>
            <div>
              <p className="text-2xl font-black">∞</p>
              <p className="mt-2 text-xs text-[#858078]">لحظات ممتعة</p>
            </div>
            <div>
              <p className="text-2xl font-black">RTL</p>
              <p className="mt-2 text-xs text-[#858078]">واجهة عربية</p>
            </div>
          </div>
        </div>

        {/* FEATURED GAME */}
        <div className="relative">
          <div className="absolute -inset-5 rounded-[35px] bg-[#c6a66b]/[0.05] blur-2xl" />

          <div className="relative overflow-hidden rounded-[28px] border border-[#c6a66b]/20 bg-[#151516] p-7 shadow-2xl shadow-black/40 md:p-10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]">
                اللعبة المميزة
              </span>
              <span className="rounded-full border border-[#c6a66b]/20 bg-[#c6a66b]/10 px-3 py-1.5 text-[10px] text-[#d9bb83]">
                متاحة الآن
              </span>
            </div>

            <div className="my-12 flex flex-col items-center text-center">
              <div className="grid h-36 w-36 place-items-center rounded-[35px] border border-[#c6a66b]/30 bg-gradient-to-br from-[#c6a66b]/20 to-transparent text-7xl text-[#d9bb83] shadow-xl shadow-black/30">
                ✎
              </div>

              <p className="mt-8 text-xs font-bold tracking-[0.3em] text-[#c6a66b]">
                DRAW & GUESS
              </p>
              <h2 className="mt-3 text-3xl font-black">
                ارسم وخمّن
              </h2>
              <p className="mt-4 max-w-xs text-sm leading-8 text-[#99958c]">
                لاعب يرسم، والبقية يحاولون اكتشاف الكلمة السرية.
                من سيكون الأسرع؟
              </p>

              <a
                href="/play"
                className="mt-7 w-full rounded-xl bg-[#c6a66b] px-6 py-4 text-center font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
              >
                {isLoggedIn ? "العب الآن ←" : "ابدأ اللعب ←"}
              </a>
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-white/[0.07] pt-6 text-center">
              <div>
                <p className="text-xl font-black text-[#d9bb83]">رسم</p>
                <p className="mt-2 text-xs text-[#858078]">إبداع</p>
              </div>
              <div>
                <p className="text-xl font-black text-[#d9bb83]">تخمين</p>
                <p className="mt-2 text-xs text-[#858078]">سرعة</p>
              </div>
              <div>
                <p className="text-xl font-black text-[#d9bb83]">XP</p>
                <p className="mt-2 text-xs text-[#858078]">نقاط</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GAMES */}
      <section id="games" className="mx-auto max-w-7xl px-5 py-20 md:px-8">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs font-bold tracking-[0.3em] text-[#c6a66b]">
              مكتبة الألعاب
            </p>
            <h2 className="mt-4 text-3xl font-black md:text-4xl">
              اختر طريقة لعبك
            </h2>
            <p className="mt-3 text-sm text-[#858078]">
              تجارب جماعية تجمعك مع مجتمعك.
            </p>
          </div>
          <span className="text-xs text-[#858078]">01 — 03</span>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {games.map((game) => (
            <article
              key={game.number}
              className="group rounded-2xl border border-white/[0.07] bg-[#151516] p-6 transition duration-300 hover:-translate-y-1 hover:border-[#c6a66b]/40"
            >
              <div className="mb-8 flex h-44 items-center justify-center rounded-xl border border-white/[0.04] bg-gradient-to-br from-[#c6a66b]/10 to-transparent">
                <span className="text-6xl text-[#c6a66b] transition duration-300 group-hover:scale-110">
                  {game.icon}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-[0.2em] text-[#c6a66b]">
                  {game.english}
                </span>
                <span className="text-xs text-[#858078]">
                  {game.number}
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold">{game.name}</h3>

              <p className="mt-3 min-h-14 text-sm leading-7 text-[#99958c]">
                {game.description}
              </p>

              <div className="mt-7 border-t border-white/[0.07] pt-5">
                {game.available ? (
                  <a
                    href="/play"
                    className="flex items-center justify-between text-sm font-bold text-[#d9bb83] transition hover:text-[#f0d49d]"
                  >
                    <span>العب الآن</span>
                    <span>←</span>
                  </a>
                ) : (
                  <span className="text-xs font-bold text-[#77736c]">
                    {game.status}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ROOMS */}
      <section id="rooms" className="mx-auto max-w-7xl px-5 py-16 md:px-8">
        <div className="rounded-3xl border border-[#c6a66b]/15 bg-gradient-to-l from-[#c6a66b]/[0.07] to-[#151516] p-8 md:p-12">
          <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
            <div>
              <p className="text-xs font-bold tracking-[0.25em] text-[#c6a66b]">
                PLAY TOGETHER
              </p>
              <h2 className="mt-4 text-3xl font-black">
                مكانك القادم مع أصدقائك
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-8 text-[#99958c]">
                أنشئ غرفتك الخاصة، ادعُ أصدقاءك، وابدأ المنافسة.
              </p>
            </div>

            <a
              href="/play"
              className="shrink-0 rounded-xl border border-[#c6a66b]/30 px-6 py-4 text-sm font-bold text-[#d9bb83] transition hover:bg-[#c6a66b]/10"
            >
              {isLoggedIn ? "دخول الغرف ←" : "ابدأ اللعب ←"}
            </a>
          </div>
        </div>
      </section>

      {/* COMMUNITY */}
      <section
        id="community"
        className="mx-auto max-w-7xl px-5 py-20 md:px-8"
      >
        <div className="rounded-3xl border border-white/[0.07] bg-[#151516] p-8 text-center md:p-14">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-2xl text-[#d9bb83]">
            ✦
          </div>

          <p className="mt-7 text-xs font-bold tracking-[0.3em] text-[#c6a66b]">
            YOUR COMMUNITY
          </p>
          <h2 className="mt-4 text-3xl font-black">
            مجتمعك يستحق مساحة خاصة
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-8 text-[#99958c]">
            منصة تجمع اللاعبين وصنّاع المحتوى في مكان واحد،
            مع ألعاب جماعية وتحديات ونظام نقاط ومكافآت.
          </p>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-white/[0.07] px-6 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <p className="text-sm font-bold text-[#d9bb83]">
            GAMING HUB
          </p>
          <p className="text-xs text-[#77736c]">
            مساحة تجمعنا على اللعب والمنافسة
          </p>
          <p className="text-xs text-[#77736c]">© 2026</p>
        </div>
      </footer>
    </main>
  );
}
