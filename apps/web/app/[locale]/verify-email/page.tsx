
"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";

type VerificationStatus = "loading" | "success" | "error";

export default function VerifyEmailPage() {
  const locale = useLocale();
  const t = useTranslations("VerifyEmail");

  const [status, setStatus] =
    useState<VerificationStatus>("loading");

  const [message, setMessage] = useState(t("loading"));

  useEffect(() => {
    const token = new URLSearchParams(
      window.location.search,
    ).get("token");

    if (!token) {
      setStatus("error");
      setMessage(t("invalidToken"));
      return;
    }

    const verifyEmail = async () => {
      try {
        const response = await apiFetch(locale, 
          `${process.env.NEXT_PUBLIC_API_URL}/auth/verify-email?token=${encodeURIComponent(token)}`,
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || t("error"));
        }

        setStatus("success");
        setMessage(t("success"));
      } catch (error) {
        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : t("unexpectedError"),
        );
      }
    };

    verifyEmail();
  }, [t]);

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0c0c0d",
        color: "#f4f0e8",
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
          background: "#151516",
          textAlign: "center",
        }}
      >
        <h1
          style={{
            color: "#c6a66b",
            marginBottom: "20px",
            fontWeight: "bold",
          }}
        >
          {t("title")}
        </h1>

        <p>{message}</p>

        {status === "loading" && (
          <p style={{ marginTop: "16px", color: "#99958c" }}>
            {t("pleaseWait")}
          </p>
        )}

        {status === "success" && (
          <p style={{ marginTop: "16px", color: "#86c99a" }}>
            {t("successHint")}
          </p>
        )}

        {status === "error" && (
          <p style={{ marginTop: "16px", color: "#e58b8b" }}>
            {t("errorHint")}
          </p>
        )}
      </section>
    </main>
  );
}
