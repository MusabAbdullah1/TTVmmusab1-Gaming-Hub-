
"use client";

import { useState, FormEvent } from "react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/forgot-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "تعذر إرسال طلب الاستعادة.",
        );
      }

      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ غير متوقع.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-[#0c0c0d] px-5 py-12 text-[#f4f0e8]"
    >
      <div className="w-full max-w-md">
        <a href="/" className="mb-10 flex items-center justify-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-2xl text-[#d9bb83]">
            ✦
          </div>
          <div>
            <p className="text-xl font-black tracking-wide">GAMING HUB</p>
            <p className="text-[9px] tracking-[0.3em] text-[#c6a66b]" dir="ltr">
              PLAY · CONNECT · COMPETE
            </p>
          </div>
        </a>

        <section className="rounded-3xl border border-white/[0.08] bg-[#151516] p-7 shadow-2xl shadow-black/30 sm:p-9">
          <p className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]" dir="ltr">
            ACCOUNT RECOVERY
          </p>

          <h1 className="mt-3 text-3xl font-black">
            نسيت كلمة المرور؟
          </h1>

          <p className="mt-3 text-sm leading-7 text-[#99958c]">
            أدخل بريدك الإلكتروني وسنرسل لك رابطًا آمنًا لإعادة تعيين كلمة المرور.
          </p>

          {success ? (
            <div className="mt-7 rounded-xl border border-[#c6a66b]/20 bg-[#c6a66b]/10 p-5">
              <p className="font-bold text-[#dfc18a]">
                تم استلام طلبك
              </p>
              <p className="mt-2 text-sm leading-7 text-[#d9d2c5]">
                إذا كان الحساب موجودًا ومؤهلًا للاستعادة، فستصلك رسالة على بريدك الإلكتروني.
              </p>
              <p className="mt-2 text-xs text-[#99958c]">
                تحقق أيضًا من مجلد الرسائل غير المرغوب فيها.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
                >
                  البريد الإلكتروني
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.com"
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-left text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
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
                disabled={loading}
                className="w-full rounded-xl bg-[#c6a66b] px-5 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? "جارٍ إرسال الطلب..." : "إرسال رابط الاستعادة"}
              </button>
            </form>
          )}

          <div className="mt-7 border-t border-white/[0.07] pt-6 text-center">
            <a
              href="/login"
              className="text-sm font-bold text-[#d9bb83] transition hover:text-[#f0d49d]"
            >
              العودة إلى تسجيل الدخول
            </a>
          </div>
        </section>

        <p className="mt-7 text-center text-xs text-[#66615a]" dir="ltr">
          GAMING HUB © 2026
        </p>
      </div>
    </main>
  );
}
