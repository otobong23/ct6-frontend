"use client";

import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AuthShell, BackPill } from "@/components/AuthShell";
import { OtpInput } from "@/components/0tpInput";
import { Button } from "@/components/Button";
import { useCountdown } from "@/components/useCountdown";
import { authApi } from "@/lib/endpoints";

export default function ResetPasswordVerifyPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [values, setValues] = useState<string[]>(Array(6).fill(""));
  const { seconds, reset } = useCountdown(59);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const code = values.join("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const email = sessionStorage.getItem("passwordResetEmail");
    if (!email) {
      setError("Your password reset session has expired. Request a new code.");
      return;
    }
    if (code.length !== 6) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await authApi.verifyPasswordResetCode({ email, code });
      sessionStorage.setItem("passwordResetToken", response.token);
      router.push("/forgot-password/new-password");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Invalid or expired code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    const email = sessionStorage.getItem("passwordResetEmail");
    if (!email) {
      setError("Your password reset session has expired. Request a new code.");
      return;
    }
    setError("");
    try {
      await authApi.forgotPassword({ email });
      setValues(Array(6).fill(""));
      reset();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not resend the code. Please try again.");
    }
  }

  return (
    <AuthShell
      topSlot={<BackPill />}
      title={t("Reset password")}
      subtitle={t("Now enter six digit code sent to your email")}
    >
      <form onSubmit={handleSubmit} className="stack-lg">
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <OtpInput values={values} onChange={setValues} />

        <p className="otp-note">
          {t("Send again in")}{" "}
          {seconds > 0 ? (
            <span className="text-accent">{seconds}{t("s")}</span>
          ) : (
            <button type="button" onClick={handleResend} className="link-accent" style={{ display: "inline" }}>
              {t("Resend")}
            </button>
          )}
        </p>

        <Button type="submit" disabled={code.length !== 6 || submitting}>
          {submitting ? t("Verifying") : t("Verify")}
        </Button>
      </form>
    </AuthShell>
  );
}
