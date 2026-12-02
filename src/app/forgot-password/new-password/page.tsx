"use client";

import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AuthShell, BackPill } from "@/components/AuthShell";
import { PasswordField } from "@/components/PasswordField";
import { Button } from "@/components/Button";
import { authApi } from "@/lib/endpoints";

const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

export default function NewPasswordPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string }>({});
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!PASSWORD_RE.test(password))
      next.password =
        "Password must be eight characters or above, must also contain upper case, lowercase and special characters";
    if (confirmPassword !== password || !confirmPassword)
      next.confirmPassword = "Password Dosen't match";
    setErrors(next);
    if (Object.keys(next).length === 0) {
      const token = sessionStorage.getItem("passwordResetToken");
      if (!token) {
        setApiError("Your password reset session has expired. Request a new code.");
        return;
      }
      setSubmitting(true);
      setApiError("");
      try {
        await authApi.resetPassword({ token, newPassword: password });
        sessionStorage.removeItem("passwordResetEmail");
        sessionStorage.removeItem("passwordResetToken");
        router.replace("/login?passwordReset=1");
      } catch (error) {
        setApiError(error instanceof Error ? error.message : "Could not reset password. Please request a new code.");
      } finally {
        setSubmitting(false);
      }
    }
  }

  return (
    <AuthShell
      topSlot={<BackPill />}
      title={t("Reset password")}
      subtitle={t("Now set new security key")}
    >
      <form onSubmit={handleSubmit} className="stack">
        {apiError && <p role="alert" className="text-sm text-red-500">{apiError}</p>}
        <div>
          <p className="field-label">{t("Set new password")}</p>
          <PasswordField
            placeholder={t("Confirm Password")}
            value={password}
            onChange={setPassword}
            error={errors.password}
          />
        </div>
        <div>
          <p className="field-label">{t("Confirm password")}</p>
          <PasswordField
            placeholder={t("Confirm Password")}
            value={confirmPassword}
            onChange={setConfirmPassword}
            error={errors.confirmPassword}
          />
        </div>

        <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : t("Save")}</Button>
      </form>
    </AuthShell>
  );
}
