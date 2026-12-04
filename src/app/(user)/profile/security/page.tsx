"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { BackPill } from "@/components/AuthShell";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { PasswordField } from "@/components/PasswordField";
import { OtpInput } from "@/components/0tpInput";
import { useCountdown } from "@/components/useCountdown";
import { useAuth } from "@/context/AuthContext";
import { userApi } from "@/lib/endpoints";

export default function SecurityPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, loading: profileLoading, refreshProfile } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedAction, setSavedAction] = useState<"create" | "change" | "reset" | null>(null);
  const [resetStep, setResetStep] = useState<"manage" | "verify" | "reset">("manage");
  const [resetCode, setResetCode] = useState<string[]>(Array(6).fill(""));
  const [resetToken, setResetToken] = useState("");
  const [resetting, setResetting] = useState(false);
  const { seconds: resendSeconds, reset: resetResendCountdown } = useCountdown(59);
  const [returnTo, setReturnTo] = useState("");
  const hasWalletPassword = Boolean(user?.walletPassword);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("returnTo") || "";
    setReturnTo(requested.startsWith("/") && !requested.startsWith("//") ? requested : "");
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSavedAction(null);
    if (newPassword.length < 8) {
      setError(t("Wallet password must be at least 8 characters"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t("Passwords do not match"));
      return;
    }
    if (hasWalletPassword && !currentPassword) {
      setError(t("Enter your current wallet password"));
      return;
    }

    setSaving(true);
    try {
      const action = hasWalletPassword ? "change" : "create";
      if (action === "change") {
        await userApi.walletPassword.change({ currentPassword, newPassword });
      } else {
        await userApi.walletPassword.create({ newPassword });
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSavedAction(action);
      await refreshProfile().catch(() => {});
      if (action === "create" && returnTo) router.replace(returnTo);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("Could not update wallet password"));
    } finally {
      setSaving(false);
    }
  }

  async function sendWalletResetCode() {
    setError("");
    setSavedAction(null);
    setResetting(true);
    try {
      await userApi.walletPassword.sendResetCode();
      setResetCode(Array(6).fill(""));
      resetResendCountdown();
      setResetStep("verify");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("Could not send wallet password reset code"));
    } finally {
      setResetting(false);
    }
  }

  async function handleVerifyResetCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = resetCode.join("");
    if (code.length !== 6) {
      setError(t("Enter the six digit code"));
      return;
    }
    setError("");
    setResetting(true);
    try {
      const response = await userApi.walletPassword.verifyResetCode({ code });
      setResetToken(response.token);
      setNewPassword("");
      setConfirmPassword("");
      setResetStep("reset");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("Invalid or expired code"));
    } finally {
      setResetting(false);
    }
  }

  async function handleResetWalletPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      setError(t("Wallet password must be at least 8 characters"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t("Passwords do not match"));
      return;
    }
    if (!resetToken) {
      setError(t("Your reset session has expired. Request a new code."));
      setResetStep("manage");
      return;
    }
    setResetting(true);
    try {
      await userApi.walletPassword.reset({ token: resetToken, newPassword });
      setResetToken("");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setResetStep("manage");
      setSavedAction("reset");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("Could not reset wallet password"));
    } finally {
      setResetting(false);
    }
  }

  async function handleResendResetCode() {
    setError("");
    setResetting(true);
    try {
      await userApi.walletPassword.sendResetCode();
      setResetCode(Array(6).fill(""));
      resetResendCountdown();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t("Could not resend reset code"));
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="dashboard-shell">
      <PageHeader right={<BackPill href="/profile" />} />
      <h1 className="section-title" style={{ marginTop: 20 }}>{t("Wallet password")}</h1>
      {profileLoading ? <p className="text-muted" role="status">{t("Loading...")}</p> : resetStep === "verify" ? <form onSubmit={handleVerifyResetCode} className="stack" style={{ marginTop: 20 }}>
        <p className="panel-subtitle">{t("Enter the six digit code sent to your account email")}</p>
        <OtpInput values={resetCode} onChange={setResetCode} />
        {error && <p className="field-error-text" role="alert">{error}</p>}
        <p className="otp-note">
          {t("Send again in")} {resendSeconds > 0 ? <span className="text-accent">{resendSeconds}{t("s")}</span> : <button type="button" onClick={handleResendResetCode} disabled={resetting} className="link-accent">{t("Resend")}</button>}
        </p>
        <Button type="submit" disabled={resetting || resetCode.join("").length !== 6}>{resetting ? t("Verifying...") : t("Verify code")}</Button>
        <button type="button" className="link-accent" onClick={() => { setResetStep("manage"); setError(""); }}>{t("Cancel")}</button>
      </form> : resetStep === "reset" ? <form onSubmit={handleResetWalletPassword} className="stack" style={{ marginTop: 20 }}>
        <p className="panel-subtitle">{t("Set a new wallet password")}</p>
        <div>
          <p className="field-label">{t("New wallet password")}</p>
          <PasswordField placeholder={t("New wallet password")} value={newPassword} onChange={setNewPassword} />
        </div>
        <div>
          <p className="field-label">{t("Confirm wallet password")}</p>
          <PasswordField placeholder={t("Confirm wallet password")} value={confirmPassword} onChange={setConfirmPassword} />
        </div>
        {error && <p className="field-error-text" role="alert">{error}</p>}
        <Button type="submit" disabled={resetting}>{resetting ? t("Saving...") : t("Reset wallet password")}</Button>
        <button type="button" className="link-accent" onClick={() => { setResetStep("manage"); setResetToken(""); setError(""); }}>{t("Cancel")}</button>
      </form> : <form onSubmit={handleSubmit} className="stack" style={{ marginTop: 20 }}>
        <p className="panel-subtitle">{t(hasWalletPassword ? "Change your wallet password" : "Create a wallet password for withdrawals")}</p>
        {hasWalletPassword && <div>
          <p className="field-label">{t("Current wallet password")}</p>
          <PasswordField placeholder={t("Current wallet password")} value={currentPassword} onChange={setCurrentPassword} />
          <button type="button" className="link-accent" style={{ marginTop: 8 }} onClick={sendWalletResetCode} disabled={resetting}>{t("Forgot wallet password?")}</button>
        </div>}
        <div>
          <p className="field-label">{t("New wallet password")}</p>
          <PasswordField placeholder={t("New wallet password")} value={newPassword} onChange={setNewPassword} />
        </div>
        <div>
          <p className="field-label">{t("Confirm wallet password")}</p>
          <PasswordField placeholder={t("Confirm wallet password")} value={confirmPassword} onChange={setConfirmPassword} />
        </div>
        {error && <p className="field-error-text" role="alert">{error}</p>}
        {savedAction && <p role="status">{t(savedAction === "create" ? "Wallet password created successfully" : savedAction === "reset" ? "Wallet password reset successfully" : "Wallet password updated successfully")}</p>}
        <Button type="submit" disabled={saving}>{saving ? t("Saving...") : t(hasWalletPassword ? "Change password" : "Create password")}</Button>
      </form>}
    </div>
  );
}
