"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "../../i18n/navigation";

export default function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations("Common");
  const pathname = usePathname();
  const router = useRouter();

  const nextLocale = locale === "ar" ? "en" : "ar";

  function switchLocale() {
    router.replace(pathname, { locale: nextLocale });
  }

  return (
    <button
      type="button"
      onClick={switchLocale}
      lang={nextLocale}
      aria-label={nextLocale === "ar" ? t("switchToArabic") : t("switchToEnglish")}
      className="inline-flex items-center justify-center rounded-xl border border-white/10 px-3 py-2 text-sm font-bold text-[#e5dfd3] transition hover:border-[#c6a66b]/50 hover:bg-white/[0.03]"
    >
      {nextLocale === "ar" ? "العربية" : "English"}
    </button>
  );
}


