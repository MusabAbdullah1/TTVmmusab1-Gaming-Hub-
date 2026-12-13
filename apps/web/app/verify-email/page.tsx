
"use client";

import { useEffect, useState } from "react";

type VerificationStatus = "loading" | "success" | "error";

export default function VerifyEmailPage() {
  const [status, setStatus] =
    useState<VerificationStatus>("loading");
  const [message, setMessage] = useState(
    "جاري التحقق من بريدك الإلكتروني...",
  );

  useEffect(() => {
    const token = new URLSearchParams(
      window.location.search,
    ).get("token");

    if (!token) {
      setStatus("error");
      setMessage("رابط التحقق غير صالح أو لا يحتوي على رمز.");
      return;
    }

    const verifyEmail = async () => {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/auth/verify-email?token=${encodeURIComponent(token)}`,
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "تعذر التحقق من البريد الإلكتروني.",
          );
        }

        setStatus("success");
        setMessage("تم تأكيد بريدك الإلكتروني بنجاح!");
      } catch (error) {
        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "حدث خطأ أثناء التحقق.",
        );
      }
    };

    verifyEmail();
  }, []);

  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#171717",
        color: "#f5f5f5",
        padding: "24px",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: "440px",
          padding: "36px 28px",
          border: "1px solid #38342a",
          borderRadius: "16px",
          background: "#222222",
          textAlign: "center",
        }}
      >
        <h1 style={{ color: "#c6a96b", marginBottom: "20px" }}>
          تأكيد البريد الإلكتروني
        </h1>

        <p>{message}</p>

        {status === "loading" && <p>يرجى الانتظار...</p>}

        {status === "success" && (
          <p style={{ color: "#86c99a" }}>
            يمكنك الآن متابعة استخدام حسابك.
          </p>
        )}

        {status === "error" && (
          <p style={{ color: "#e58b8b" }}>
            يمكنك طلب رابط تحقق جديد إذا انتهت صلاحية الرابط.
          </p>
        )}
      </section>
    </main>
  );
}
