
"use client";

import { useEffect, useState, FormEvent } from "react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function ResetPasswordPage() {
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
      setError("رابط الاستعادة غير صالح أو لا يحتوي على رمز.");
      return;
    }

    if (password !== confirmPassword) {
      setError("كلمتا المرور غير متطابقتين.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/reset-password`, {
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
            ? data.message.join("، ")
            : data.message || "تعذر تغيير كلمة المرور.",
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
            NEW PASSWORD
          </p>

          <h1 className="mt-3 text-3xl font-black">
            تعيين كلمة مرور جديدة
          </h1>

          <p className="mt-3 text-sm leading-7 text-[#99958c]">
            اختر كلمة مرور قوية لحسابك.
          </p>

          {success ? (
            <div className="mt-7 rounded-xl border border-[#c6a66b]/20 bg-[#c6a66b]/10 p-5">
              <p className="font-bold text-[#dfc18a]">
                تم تغيير كلمة المرور بنجاح
              </p>
              <p className="mt-2 text-sm leading-7 text-[#d9d2c5]">
                يمكنك الآن تسجيل الدخول باستخدام كلمة المرور الجديدة.
              </p>
              <a
                href="/login"
                className="mt-5 block w-full rounded-xl bg-[#c6a66b] px-5 py-4 text-center font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
              >
                الانتقال لتسجيل الدخول
              </a>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
                >
                  كلمة المرور الجديدة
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
                  placeholder="10 أحرف على الأقل"
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-left text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
                />
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-2 block text-sm font-semibold text-[#d9d2c5]"
                >
                  تأكيد كلمة المرور
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={10}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-4 py-3.5 text-left text-sm outline-none transition placeholder:text-[#66615a] focus:border-[#c6a66b]/60"
                />
              </div>

              <p className="text-xs leading-6 text-[#99958c]">
                يجب أن تحتوي كلمة المرور على حرف إنجليزي كبير وحرف صغير ورقم، وأن تكون 10 أحرف على الأقل.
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
                {loading ? "جارٍ تغيير كلمة المرور..." : "حفظ كلمة المرور الجديدة"}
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
