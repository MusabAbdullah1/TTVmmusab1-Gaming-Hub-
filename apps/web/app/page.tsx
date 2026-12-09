
const games = [
  {
    number: "01",
    name: "ارسم وخمّن",
    english: "DRAW & GUESS",
    description: "ارسم الكلمة السرية وخلي أصدقاءك يحاولون يعرفونها.",
    icon: "✎",
    status: "اللعبة الأولى",
    available: true,
  },
  {
    number: "02",
    name: "تحدي المعلومات",
    english: "QUIZ BATTLE",
    description: "اختبر معلوماتك وتنافس مع لاعبين آخرين.",
    icon: "◇",
    status: "قريباً",
    available: false,
  },
  {
    number: "03",
    name: "ساحة الثعبان",
    english: "SNAKE ARENA",
    description: "اجمع النقاط، كبّر ثعبانك ونافس الجميع.",
    icon: "〰",
    status: "قريباً",
    available: false,
  },
];

export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden text-[#f4f0e8]">

      {/* Navigation */}
      <header className="border-b border-white/[0.06]">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">

          <a href="/" className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-xl text-[#d9bb83]">
              ✦
            </div>
            <div>
              <p className="text-lg font-black tracking-wide">GAMING</p>
              <p className="text-[9px] tracking-[0.35em] text-[#c6a66b]">COMMUNITY PLATFORM</p>
            </div>
          </a>

          <div className="hidden items-center gap-8 text-sm text-[#aaa69d] md:flex">
            <a href="#home" className="transition hover:text-[#d9bb83]">الرئيسية</a>
            <a href="#games" className="transition hover:text-[#d9bb83]">الألعاب</a>
            <a href="#rooms" className="transition hover:text-[#d9bb83]">الغرف</a>
            <a href="#community" className="transition hover:text-[#d9bb83]">المجتمع</a>
          </div>

          <a
            href="#rooms"
            className="rounded-xl border border-[#c6a66b]/40 px-5 py-2.5 text-sm font-bold text-[#d9bb83] transition hover:bg-[#c6a66b]/10"
          >
            دخول المنصة
          </a>
        </nav>
      </header>

      {/* Hero */}
      <section id="home" className="relative mx-auto grid max-w-7xl items-center gap-14 px-6 py-24 md:grid-cols-2 md:py-32">

        <div className="pointer-events-none absolute -right-40 top-0 h-96 w-96 rounded-full bg-[#c6a66b]/[0.06] blur-[120px]" />

        <div className="relative">
          <div className="mb-7 inline-flex items-center gap-3 rounded-full border border-[#c6a66b]/20 bg-[#c6a66b]/[0.06] px-4 py-2">
            <span className="h-2 w-2 rounded-full bg-[#c6a66b]" />
            <span className="text-xs font-semibold tracking-wide text-[#d9bb83]">
              عالم جديد من اللعب الجماعي
            </span>
          </div>

          <h1 className="text-5xl font-black leading-[1.4] tracking-tight md:text-7xl">
            العب مع
            <br />
            مجتمعك،
            <br />
            <span className="text-[#c6a66b]">واصنع لحظتك.</span>
          </h1>

          <p className="mt-7 max-w-lg text-base leading-9 text-[#99958c] md:text-lg">
            اجتمع مع أصدقائك، أنشئ غرفتك الخاصة، العب ألعاباً جماعية
            وتنافس مع مجتمعك في تجربة تفاعلية مختلفة.
          </p>

          <div className="mt-10 flex flex-wrap gap-4">
            <a
              href="#games"
              className="rounded-xl bg-[#c6a66b] px-8 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
            >
              اكتشف الألعاب ←
            </a>
            <a
              href="#community"
              className="rounded-xl border border-white/10 px-8 py-4 font-bold text-[#e5dfd3] transition hover:border-[#c6a66b]/50 hover:bg-white/[0.03]"
            >
              تعرّف على المنصة
            </a>
          </div>

          <div className="mt-14 flex flex-wrap gap-8 border-t border-white/[0.07] pt-7">
            <div>
              <p className="text-2xl font-black text-[#d9bb83]">01</p>
              <p className="mt-1 text-xs text-[#858078]">اللعبة الأولى</p>
            </div>
            <div>
              <p className="text-2xl font-black">∞</p>
              <p className="mt-1 text-xs text-[#858078]">إمكانيات اللعب</p>
            </div>
            <div>
              <p className="text-2xl font-black">RTL</p>
              <p className="mt-1 text-xs text-[#858078]">دعم اللغة العربية</p>
            </div>
          </div>
        </div>

        {/* Featured Game */}
        <div className="relative">
          <div className="absolute -inset-5 rounded-[35px] bg-[#c6a66b]/[0.04] blur-2xl" />

          <div className="relative overflow-hidden rounded-[28px] border border-[#c6a66b]/20 bg-[#151516] p-7 shadow-2xl shadow-black/40 md:p-10">

            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]">
                اللعبة المميزة
              </span>
              <span className="rounded-full border border-[#c6a66b]/20 bg-[#c6a66b]/10 px-3 py-1.5 text-[10px] text-[#d9bb83]">
                قريباً
              </span>
            </div>

            <div className="my-14 flex flex-col items-center text-center">
              <div className="grid h-32 w-32 place-items-center rounded-[32px] border border-[#c6a66b]/30 bg-gradient-to-br from-[#c6a66b]/20 to-transparent text-6xl text-[#d9bb83] shadow-xl shadow-black/30">
                ✎
              </div>

              <p className="mt-9 text-xs font-bold tracking-[0.3em] text-[#c6a66b]">
                DRAW & GUESS
              </p>
              <h2 className="mt-3 text-3xl font-black">ارسم وخمّن</h2>
              <p className="mt-3 max-w-xs text-sm leading-7 text-[#99958c]">
                شخص يرسم، والبقية يحاولون اكتشاف الكلمة السرية.
                من سيكون الأسرع؟
              </p>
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

      {/* Games */}
      <section id="games" className="mx-auto max-w-7xl px-6 py-20">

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
                <span className="text-xs text-[#858078]">{game.number}</span>
              </div>

              <h3 className="mt-4 text-xl font-bold">{game.name}</h3>
              <p className="mt-3 min-h-14 text-sm leading-7 text-[#99958c]">
                {game.description}
              </p>

              <div className="mt-7 border-t border-white/[0.07] pt-5">
                <span className={`text-xs font-bold ${game.available ? "text-[#d9bb83]" : "text-[#77736c]"}`}>
                  {game.status}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Rooms */}
      <section id="rooms" className="mx-auto max-w-7xl px-6 py-16">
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
                أنشئ غرفتك الخاصة، ادعُ أصدقاءك وابدأ المنافسة.
                نظام الغرف قيد التطوير.
              </p>
            </div>

            <span className="shrink-0 rounded-xl border border-[#c6a66b]/30 px-6 py-4 text-sm font-bold text-[#d9bb83]">
              الغرف قادمة قريباً
            </span>
          </div>
        </div>
      </section>

      {/* Community */}
      <section id="community" className="mx-auto max-w-7xl px-6 py-20">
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
            منصة تجمع اللاعبين وصناع المحتوى في مكان واحد،
            مع ألعاب جماعية وتحديات ونظام نقاط ومكافآت.
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.07] px-6 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <p className="text-sm font-bold text-[#d9bb83]">GAMING PLATFORM</p>
          <p className="text-xs text-[#77736c]">
            مساحة تجمعنا على اللعب والمنافسة
          </p>
          <p className="text-xs text-[#77736c]">© 2026</p>
        </div>
      </footer>

    </main>
  );
}
