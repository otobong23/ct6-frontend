"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Icon } from "@iconify/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAdminUsers } from "@/hooks/queries";
import { useUpdateUser, useToggleUserSuspend, useToggleUserAdmin } from "@/hooks/queries/useAdminActions";
import { adminApi } from "@/lib/endpoints";
import type { UserProfile, CopyTradePurchaseResponse } from "@/lib/types";
import { formatUSD } from "@/lib/admin-format";
import { PhoneInput } from "@/components/PhoneInput";

// (No mock data remains — all sections now use real API calls)

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; text: string }> = {
    active: { bg: "rgba(76,175,80,0.12)", text: "#4CAF50" },
    suspended: { bg: "rgba(244,67,54,0.12)", text: "#F44336" },
    verified: { bg: "rgba(76,175,80,0.12)", text: "#4CAF50" },
    pending: { bg: "rgba(245,197,24,0.12)", text: "#F5C518" },
    rejected: { bg: "rgba(244,67,54,0.12)", text: "#F44336" },
    completed: { bg: "rgba(76,175,80,0.12)", text: "#4CAF50" },
    failed: { bg: "rgba(244,67,54,0.12)", text: "#F44336" },
    buy: { bg: "rgba(0,212,161,0.12)", text: "#00d4a1" },
    sell: { bg: "rgba(244,67,54,0.12)", text: "#F44336" },
  };
  const c = colors[status] ?? { bg: "rgba(107,119,133,0.12)", text: "#6b7785" };
  return (
    <span className="text-xs font-bold px-2.5 py-1 rounded-full" style={{ background: c.bg, color: c.text }}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function SectionCard({ title, icon, children, action }: { title: string; icon: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-xl sm:rounded-2xl p-4 sm:p-5" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
      <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
        <div className="flex items-center gap-2">
          <Icon icon={icon} width={16} className="sm:w-4.5" style={{ color: "#00d4a1" }} />
          <h3 className="text-sm sm:text-base font-semibold text-white">{title}</h3>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

export default function UserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const userId = params.userId as string;

  // Real user list — there is currently no "get user by id" endpoint,
  // so we fetch a large page and find the match client-side. If the
  // user base grows past this limit, this lookup can miss people —
  // a dedicated single-user endpoint would remove that ceiling.
  const { data: usersData, isLoading: usersLoading, isError: usersError } = useAdminUsers(1, 100);

  // One-time cleanup: scrub any stale 0-valued balance overrides that may have
  // been written to localStorage by a previous save before portfolio data loaded.
  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    const matchingUser = usersData?.data.find((item) => item._id === userId || item.userID === userId);
    const keys = [...new Set([userId, matchingUser?._id, matchingUser?.userID].filter(Boolean).map((id) => `user_override_${id}`))];
    keys.forEach((key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const override = JSON.parse(raw);
        let changed = false;
        if ("walletPassword" in override && typeof override.walletPassword !== "boolean") {
          override.walletPassword = Boolean(override.walletPassword);
          changed = true;
        }
        (["copyTradeBalance", "copyTradeWalletBalance", "balance"] as const).forEach((field) => {
          if (field in override && override[field] === 0) {
            delete override[field];
            changed = true;
          }
        });
        if (changed) {
          if (Object.keys(override).length === 0) {
            localStorage.removeItem(key);
          } else {
            localStorage.setItem(key, JSON.stringify(override));
          }
        }
      } catch {
        // ignore
      }
    });
  }, [userId, usersData]);

  const user: UserProfile | undefined = useMemo(() => {
    const raw = usersData?.data.find((u) => u._id === userId || u.userID === userId);
    if (!raw) return undefined;
    if (typeof window === "undefined") return raw;
    try {
      const rawOverride = localStorage.getItem(`user_override_${raw._id}`) || localStorage.getItem(`user_override_${raw.userID}`);
      if (rawOverride) {
        const override = JSON.parse(rawOverride);
        // Don't let 0 form-defaults overwrite real non-zero API values
        const safeOverride = Object.fromEntries(
          Object.entries(override).filter(([_, v]) => {
            if (typeof v === "number") return v !== 0;
            return v !== null && v !== undefined && v !== "";
          })
        );
        return { ...raw, ...safeOverride };
      }
    } catch {
      // ignore
    }
    return raw;
  }, [usersData, userId]);


  // ── Edit state ───────────────────────────────────────────────────────────
  // Declared before the early returns so every render calls hooks in the same order.
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    balance: "0",
    walletAddress: "",
    email: "",
    profileImage: "",
    walletPassword: "",
  });
  const [editError, setEditError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftAmount, setGiftAmount] = useState("");
  const [giftNote, setGiftNote] = useState("");
  const [giftError, setGiftError] = useState("");
  const [giftPending, setGiftPending] = useState(false);

  const updateMut = useUpdateUser();
  const suspendMut = useToggleUserSuspend();
  const adminMut = useToggleUserAdmin();
  const qc = useQueryClient();
  const deleteMut = useMutation({
    mutationFn: () => adminApi.users.delete(user?._id ?? ""),
    onSuccess: async () => {
      if (typeof window !== "undefined" && user) {
        localStorage.removeItem(`user_override_${user._id}`);
        localStorage.removeItem(`user_override_${user.userID}`);
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "users"] }),
        qc.invalidateQueries({ queryKey: ["admin", "transactions"] }),
        qc.invalidateQueries({ queryKey: ["admin", "user-transactions", userId] }),
        qc.invalidateQueries({ queryKey: ["admin", "user-copy-trade-purchases", userId] }),
        qc.invalidateQueries({ queryKey: ["admin", "copy-trade-purchases"] }),
        qc.invalidateQueries({ queryKey: ["admin", "crews"] }),
      ]);
      setDeleteOpen(false);
      router.replace("/admin/users");
    },
  });

  // ── Edit PnL state ─────────────────────────────────────────────────────────
  const [editingPnlTrade, setEditingPnlTrade] = useState<CopyTradePurchaseResponse | null>(null);
  const [pnlInput, setPnlInput] = useState("");
  const [pnlError, setPnlError] = useState("");
  const [isSavingPnl, setIsSavingPnl] = useState(false);

  const openPnlEdit = (trade: CopyTradePurchaseResponse) => {
    setEditingPnlTrade(trade);
    setPnlInput(trade.pnl !== undefined && trade.pnl !== null ? String(trade.pnl) : "0");
    setPnlError("");
  };

  const closePnlEdit = () => {
    if (!isSavingPnl) {
      setEditingPnlTrade(null);
      setPnlInput("");
      setPnlError("");
    }
  };

  const handleSavePnl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPnlTrade) return;
    const num = parseFloat(pnlInput);
    if (isNaN(num)) {
      setPnlError("Please enter a valid number for PnL");
      return;
    }
    setIsSavingPnl(true);
    setPnlError("");
    try {
      await adminApi.copyTrading.updatePurchase(editingPnlTrade._id, { pnl: num });
      qc.invalidateQueries({ queryKey: ["admin", "user-copy-trade-purchases", userId] });
      qc.invalidateQueries({ queryKey: ["admin", "copy-trade-purchases"] });
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      qc.invalidateQueries({ queryKey: ["admin", "users", userId, "copy-trades"] });
      setEditingPnlTrade(null);
    } catch (err) {
      setPnlError(err instanceof Error ? err.message : "Failed to update PnL.");
    } finally {
      setIsSavingPnl(false);
    }
  };

  const openEdit = () => {
    setEditForm({
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      phone: user?.phone ?? "",
      balance: String(user?.balance ?? 0),
      walletAddress: user?.walletAddress ?? "",
      email: user?.email ?? "",
      profileImage: user?.profileImage ?? "",
      // Password hashes are never returned. Admins can enter a new password below.
      walletPassword: "",
    });
    setEditOpen(true);
  };

  const saveEdit = async () => {
    setEditError("");
    if (editForm.walletPassword && editForm.walletPassword.length < 8) {
      setEditError("Wallet password must be at least 8 characters.");
      return;
    }
    try {
      const newBalance = Number(editForm.balance) || 0;

      // 1. Update user record (balance, profile fields, etc.)
      await updateMut.mutateAsync({
        id: user?._id ?? "",
        data: {
          firstName: editForm.firstName || undefined,
          lastName: editForm.lastName || undefined,
          email: editForm.email || undefined,
          phone: editForm.phone || undefined,
          balance: newBalance,
          walletAddress: editForm.walletAddress || undefined,
          profileImage: editForm.profileImage || undefined,
          walletPassword: editForm.walletPassword || undefined,
        },
      });

      setEditOpen(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to update user.");
    }
  };

  const submitGift = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(giftAmount);
    if (!user || !Number.isFinite(amount) || amount <= 0) {
      setGiftError("Enter a valid amount greater than zero.");
      return;
    }
    setGiftPending(true);
    setGiftError("");
    try {
      const response = await adminApi.users.gift(user._id, { amount, note: giftNote.trim() || undefined });
      if (typeof window !== "undefined") {
        for (const id of [user._id, user.userID]) {
          const key = `user_override_${id}`;
          try {
            const override = JSON.parse(localStorage.getItem(key) || "{}");
            localStorage.setItem(key, JSON.stringify({
              ...override,
              balance: response.user.balance,
              transactionCount: response.user.transactionCount,
            }));
          } catch {
            // Ignore stale local overrides; the API query will refresh the displayed values.
          }
        }
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "users"] }),
        qc.invalidateQueries({ queryKey: ["admin", "transactions"] }),
        qc.invalidateQueries({ queryKey: ["admin", "user-transactions", userId] }),
      ]);
      setGiftOpen(false);
      setGiftAmount("");
      setGiftNote("");
    } catch (err) {
      setGiftError(err instanceof Error ? err.message : "Could not gift balance to this user.");
    } finally {
      setGiftPending(false);
    }
  };

  const handleEditBackdrop: React.MouseEventHandler<HTMLDivElement> = () => {
    if (!updateMut.isPending) setEditOpen(false);
  };
  const { data: copyTradePurchasesData, isLoading: copyTradesLoading } = useQuery({
    queryKey: ["admin", "user-copy-trade-purchases", userId],
    queryFn: () => adminApi.copyTrading.userPurchases(userId, { limit: 50 }),
    enabled: !!userId,
  });

  const { data: txData, isLoading: txLoading } = useQuery({
    queryKey: ["admin", "user-transactions", userId],
    queryFn: () => adminApi.transactions.list({ page: 1, limit: 100, user: userId }),
    enabled: !!userId,
  });
  const userTx = txData?.data ?? [];

  if (usersLoading) {
    return (
      <div className="p-4 sm:p-8 flex flex-col items-center justify-center min-h-[60vh]">
        <Icon icon="mdi:loading" width={40} className="animate-spin mb-4" style={{ color: "#00d4a1" }} />
        <p className="text-sm" style={{ color: "#6b7785" }}>Loading user...</p>
      </div>
    );
  }

  if (usersError) {
    return (
      <div className="p-4 sm:p-8 flex flex-col items-center justify-center min-h-[60vh]">
        <Icon icon="mdi:alert-circle-outline" width={48} className="mb-4" style={{ color: "#F44336" }} />
        <h2 className="text-lg sm:text-xl font-bold text-white mb-2">Couldn&apos;t Load User</h2>
        <p className="text-xs sm:text-sm mb-6" style={{ color: "#6b7785" }}>
          Something went wrong fetching the user list. Please try again.
        </p>
        <button
          onClick={() => router.push("/admin/users")}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
          style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}
        >
          <Icon icon="mdi:arrow-left" width={16} />
          Back to Users
        </button>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="p-4 sm:p-8 flex flex-col items-center justify-center min-h-[60vh]">
        <Icon icon="mdi:account-off" width={48} className="sm:w-16 sm:h-16 mb-4" style={{ color: "#6b7785" }} />
        <h2 className="text-lg sm:text-xl font-bold text-white mb-2">User Not Found</h2>
        <p className="text-xs sm:text-sm mb-6" style={{ color: "#6b7785" }}>
          The user ID &quot;{userId}&quot; does not exist.
        </p>
        <button
          onClick={() => router.push("/admin/users")}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
          style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}
        >
          <Icon icon="mdi:arrow-left" width={16} />
          Back to Users
        </button>
      </div>
    );
  }

  const isSuspended = user.isSuspended ?? false;
  const initials = `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase() || user.email[0].toUpperCase();


  return (
    <>
      {deleteOpen && (
        <div className="fixed inset-0 z-80 flex items-center justify-center bg-black/80 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !deleteMut.isPending) setDeleteOpen(false); }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-user-title" className="w-full max-w-md rounded-2xl p-5 sm:p-6" style={{ background: "#151d2d", border: "1px solid #7f1d1d" }}>
            <div className="mb-4 flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-red-400"><Icon icon="mdi:alert-outline" width={22} /></span>
              <div>
                <h2 id="delete-user-title" className="text-lg font-bold text-white">Delete user account?</h2>
                <p className="mt-1 text-sm text-penny-text-muted">This permanently deletes {user.email}, their transactions, crew data, copy-trading purchases, earners, and orders.</p>
              </div>
            </div>
            {deleteMut.error && <p role="alert" className="mb-4 text-sm text-red-300">{deleteMut.error instanceof Error ? deleteMut.error.message : "Could not delete this user."}</p>}
            <div className="flex gap-3">
              <button type="button" disabled={deleteMut.isPending} onClick={() => setDeleteOpen(false)} className="flex-1 rounded-xl border border-[#303b50] py-3 text-sm font-semibold text-penny-text-muted disabled:opacity-50">Cancel</button>
              <button type="button" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate()} className="flex-1 rounded-xl bg-red-500 py-3 text-sm font-bold text-white disabled:opacity-50">
                {deleteMut.isPending ? "Deleting..." : "Delete user"}
              </button>
            </div>
          </section>
        </div>
      )}
      {giftOpen && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/80 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !giftPending) setGiftOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="gift-user-title" className="w-full max-w-md rounded-2xl p-5 sm:p-6" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 id="gift-user-title" className="text-lg font-bold text-white">Gift user balance</h2>
                <p className="mt-1 text-xs text-penny-text-muted">The gift will be recorded as a SYSTEM transaction.</p>
              </div>
              <button type="button" disabled={giftPending} onClick={() => setGiftOpen(false)} className="rounded-lg p-2 text-penny-text-muted hover:text-white" aria-label="Close gift dialog"><Icon icon="mdi:close" width={20} /></button>
            </div>
            <form onSubmit={submitGift} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="gift-amount" className="text-xs font-semibold text-penny-text-muted">Amount (USD)</label>
                <input id="gift-amount" type="number" min="0.01" step="0.01" required value={giftAmount} onChange={(event) => setGiftAmount(event.target.value)} className="w-full rounded-xl px-4 py-3 text-sm text-white" style={{ background: "#0d1624", border: "1px solid #252f45" }} />
              </div>
              <div className="space-y-2">
                <label htmlFor="gift-note" className="text-xs font-semibold text-penny-text-muted">Note (optional)</label>
                <textarea id="gift-note" maxLength={500} rows={3} value={giftNote} onChange={(event) => setGiftNote(event.target.value)} placeholder="Reason for this gift" className="w-full rounded-xl px-4 py-3 text-sm text-white placeholder:text-[#6b7785]" style={{ background: "#0d1624", border: "1px solid #252f45" }} />
              </div>
              {giftError && <p role="alert" className="text-xs text-red-300">{giftError}</p>}
              <div className="flex gap-3 pt-1">
                <button type="button" disabled={giftPending} onClick={() => setGiftOpen(false)} className="flex-1 rounded-xl border border-[#303b50] py-3 text-sm font-semibold text-penny-text-muted disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={giftPending} className="flex-1 rounded-xl bg-emerald-400 py-3 text-sm font-bold text-[#0d1624] disabled:opacity-50">{giftPending ? "Gifting..." : "Gift balance"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Edit Modal */}
      {editOpen && (
        <>
          <div className="fixed inset-0 z-60 bg-black/80" onClick={handleEditBackdrop} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-60 w-[95%] sm:w-100 max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-6"
            style={{ background: "#151d2d", border: "1px solid #252f45" }}
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-white">Edit User</h2>
              <button
                onClick={() => setEditOpen(false)}
                className="p-2 rounded-lg"
                style={{ background: "#0d1624" }}
              >
                <Icon icon="mdi:close" width={18} style={{ color: "#9aa3b0" }} />
              </button>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); saveEdit(); }} className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>First Name</label>
                <input
                  value={editForm.firstName}
                  onChange={(e) => setEditForm(f => ({ ...f, firstName: e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-xl text-sm"
                  style={{ background: "#0d1624", border: "1px solid #252f45", color: "white" }}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Last Name</label>
                <input
                  value={editForm.lastName}
                  onChange={(e) => setEditForm(f => ({ ...f, lastName: e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-xl text-sm"
                  style={{ background: "#0d1624", border: "1px solid #252f45", color: "white" }}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Phone</label>
                <PhoneInput
                  value={editForm.phone}
                  onChange={(phone) => setEditForm((form) => ({ ...form, phone }))}
                  placeholder="Phone number"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Cash Balance ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.balance}
                    onChange={(e) => setEditForm(f => ({ ...f, balance: e.target.value }))}
                    className="w-full px-4 py-2.5 rounded-xl text-sm"
                    style={{ background: "#0d1624", border: "1px solid #252f45", color: "white" }}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Wallet Address</label>
                <input
                  value={editForm.walletAddress}
                  onChange={(e) => setEditForm(f => ({ ...f, walletAddress: e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-xl text-sm"
                  style={{ background: "#0d1624", border: "1px solid #252f45", color: "white" }}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Set Wallet Password</label>
                <p className="text-[10px]" style={{ color: "#6b7785" }}>Current status: {user.walletPassword ? "Set" : "Not set"}</p>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={editForm.walletPassword}
                  onChange={(e) => setEditForm(f => ({ ...f, walletPassword: e.target.value }))}
                  placeholder="Leave blank to keep the current password"
                  className="w-full px-4 py-2.5 rounded-xl text-sm"
                  style={{ background: "#0d1624", border: "1px solid #252f45", color: "white" }}
                />
                <p className="text-[10px]" style={{ color: "#6b7785" }}>A new password replaces the current one. The stored password is never displayed.</p>
              </div>
              {editError && (
                <div className="flex items-start gap-2 p-3 rounded-xl text-xs"
                  style={{ background: "rgba(244,67,54,0.1)", border: "1px solid rgba(244,67,54,0.3)", color: "#F44336" }}>
                  <Icon icon="mdi:alert-circle" width={16} className="shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="flex-1 py-3 rounded-xl font-bold"
                  style={{ background: "#0d1624", color: "#9aa3b0", border: "1px solid #252f45" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateMut.isPending}
                  className="flex-1 py-3 rounded-xl font-bold"
                  style={{ background: "#00d4a1", color: "#0d1624" }}
                >
                  {updateMut.isPending ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {/* Edit PnL Modal */}
      {editingPnlTrade && (
        <>
          <div className="fixed inset-0 z-60 bg-black/80" onClick={closePnlEdit} />
          <div
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-60 w-[95%] sm:w-105 rounded-2xl p-5 sm:p-6"
            style={{ background: "#151d2d", border: "1px solid #252f45" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white">Edit Live Profit (PnL)</h2>
                <p className="text-xs" style={{ color: "#6b7785" }}>
                  {editingPnlTrade.traderName} · Invested: {formatUSD(editingPnlTrade.amountInvested)}
                </p>
              </div>
              <button
                type="button"
                onClick={closePnlEdit}
                disabled={isSavingPnl}
                className="p-2 rounded-lg transition-colors cursor-pointer"
                style={{ background: "#0d1624" }}
              >
                <Icon icon="mdi:close" width={18} style={{ color: "#9aa3b0" }} />
              </button>
            </div>

            <form onSubmit={handleSavePnl} className="space-y-4">
              <div className="p-3 rounded-xl flex items-center justify-between" style={{ background: "#0d1624", border: "1px solid #252f45" }}>
                <span className="text-xs" style={{ color: "#6b7785" }}>Current PnL:</span>
                <span className="text-sm font-bold" style={{ color: (editingPnlTrade.pnl ?? 0) >= 0 ? "#00d4a1" : "#F44336" }}>
                  {(editingPnlTrade.pnl ?? 0) >= 0 ? "+" : ""}{formatUSD(editingPnlTrade.pnl ?? 0)}
                </span>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>
                  New PnL ($) <span className="font-normal">(positive or negative)</span>
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={pnlInput}
                  onChange={(e) => {
                    setPnlInput(e.target.value);
                    setPnlError("");
                  }}
                  placeholder="e.g. 150.00 or -25.50"
                  className="w-full px-4 py-2.5 rounded-xl text-sm"
                  style={{ background: "#0d1624", border: `1px solid ${pnlError ? "#F44336" : "#252f45"}`, color: "white" }}
                  autoFocus
                />
              </div>

              {pnlInput && !isNaN(parseFloat(pnlInput)) && editingPnlTrade.amountInvested > 0 && (
                <div className="text-xs flex justify-between px-1" style={{ color: "#9aa3b0" }}>
                  <span>Return Rate:</span>
                  <span className="font-semibold" style={{ color: parseFloat(pnlInput) >= 0 ? "#00d4a1" : "#F44336" }}>
                    {parseFloat(pnlInput) >= 0 ? "+" : ""}
                    {((parseFloat(pnlInput) / editingPnlTrade.amountInvested) * 100).toFixed(2)}%
                  </span>
                </div>
              )}

              {pnlError && (
                <div
                  className="flex items-start gap-2 p-3 rounded-xl text-xs"
                  style={{ background: "rgba(244,67,54,0.1)", border: "1px solid rgba(244,67,54,0.3)", color: "#F44336" }}
                >
                  <Icon icon="mdi:alert-circle" width={16} className="shrink-0 mt-0.5" />
                  <span>{pnlError}</span>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={closePnlEdit}
                  disabled={isSavingPnl}
                  className="flex-1 py-2.5 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
                  style={{ background: "#0d1624", color: "#9aa3b0", border: "1px solid #252f45" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPnl}
                  className="flex-1 py-2.5 rounded-xl font-bold text-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  style={{ background: "#00d4a1", color: "#0d1624" }}
                >
                  {isSavingPnl ? (
                    <>
                      <Icon icon="mdi:loading" width={16} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save PnL"
                  )}
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      <div className="p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6 max-w-7xl">
        {/* Back Button */}
        <button
          onClick={() => router.push("/admin/users")}
          className="flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors"
          style={{ color: "#6b7785" }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#00d4a1")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#6b7785")}
        >
          <Icon icon="mdi:arrow-left" width={14} className="sm:w-4 sm:h-4" />
          <span className="hidden sm:inline">Back to Users</span>
          <span className="sm:hidden">Back</span>
        </button>

        {/* Header Card */}
      <div className="rounded-xl sm:rounded-2xl p-4 sm:p-6" style={{ background: "linear-gradient(135deg, #151d2d 0%, #1a2538 100%)", border: "1px solid #252f45" }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-base sm:text-xl font-bold" style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}>
              {initials}
            </div>
            <div>
              <div className="flex items-center gap-2 sm:gap-3">
                <h1 className="text-lg sm:text-xl lg:text-2xl font-bold text-white">
                  {user.firstName || user.lastName
                    ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim()
                    : user.email}
                </h1>
                <StatusBadge status={isSuspended ? "suspended" : "active"} />
              </div>
              <p className="text-xs sm:text-sm" style={{ color: "#6b7785" }}>{user.userID}</p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => { setGiftError(""); setGiftOpen(true); }}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              style={{ background: "rgba(0,212,161,0.12)", color: "#00d4a1" }}
            >
              <Icon icon="mdi:gift-outline" width={15} />
              Gift Balance
            </button>
            <button
              type="button"
              onClick={() => suspendMut.mutate({ id: user._id, isSuspended: !isSuspended })}
              disabled={suspendMut.isPending}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              style={{ background: isSuspended ? "rgba(76,175,80,0.1)" : "rgba(244,67,54,0.1)", color: isSuspended ? "#4CAF50" : "#F44336" }}
            >
              {suspendMut.isPending
                ? <Icon icon="mdi:loading" width={14} className="animate-spin" />
                : <Icon icon={isSuspended ? "mdi:account-check" : "mdi:block-helper"} width={14} className="sm:w-4 sm:h-4" />}
              {isSuspended ? "Reactivate" : "Suspend"}
            </button>
            <button
              type="button"
              onClick={() => adminMut.mutate({ id: user._id, isAdmin: !user.isAdmin })}
              disabled={adminMut.isPending}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              style={{ background: user.isAdmin ? "rgba(245,197,24,0.1)" : "rgba(0,212,161,0.1)", color: user.isAdmin ? "#F5C518" : "#00d4a1" }}
            >
              {adminMut.isPending
                ? <Icon icon="mdi:loading" width={14} className="animate-spin" />
                : <Icon icon="mdi:shield-account" width={14} className="sm:w-4 sm:h-4" />}
              {user.isAdmin ? "Remove Admin" : "Make Admin"}
            </button>
            <button
              type="button"
              onClick={() => { deleteMut.reset(); setDeleteOpen(true); }}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              style={{ background: "rgba(244,67,54,0.1)", color: "#F44336" }}
            >
              <Icon icon="mdi:delete-outline" width={15} />
              Delete User
            </button>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl sm:rounded-2xl p-4 sm:p-5" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
          <p className="text-[10px] sm:text-xs mb-2" style={{ color: "#6b7785" }}>Cash Balance</p>
          <p className="text-sm sm:text-base lg:text-lg font-bold" style={{ color: "#00d4a1" }}>{formatUSD(user.balance)}</p>
        </div>
        <div className="rounded-xl sm:rounded-2xl p-4 sm:p-5" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
          <p className="text-[10px] sm:text-xs mb-2" style={{ color: "#6b7785" }}>Transactions</p>
          <p className="text-sm sm:text-base lg:text-lg font-bold text-white">{user.transactionCount ?? 0}</p>
        </div>
        <div className="rounded-xl sm:rounded-2xl p-4 sm:p-5" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
          <p className="text-[10px] sm:text-xs mb-2" style={{ color: "#6b7785" }}>Account Type</p>
          <p className="text-sm sm:text-base font-bold" style={{ color: user.isAdmin ? "#F5C518" : "#9aa3b0" }}>
            {user.isAdmin ? "Admin" : isSuspended ? "Suspended" : "User"}
          </p>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Left Column */}
        <div className="space-y-4 sm:space-y-6">
          <SectionCard
            title="Profile Information"
            icon="mdi:account"
            action={
              <button
                type="button"
                onClick={openEdit}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer"
                style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}
              >
                <Icon icon="mdi:pencil" width={12} className="sm:w-3.5 sm:h-3.5" />
                Edit
              </button>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div className="space-y-1">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>First Name</label>
                <p className="text-xs sm:text-sm font-medium text-white">{user.firstName ?? "—"}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Last Name</label>
                <p className="text-xs sm:text-sm font-medium text-white">{user.lastName ?? "—"}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>User ID</label>
                <p className="text-xs sm:text-sm font-medium text-white">{user.userID}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Email</label>
                <p className="text-xs sm:text-sm font-medium text-white truncate">{user.email}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Phone</label>
                <p className="text-xs sm:text-sm font-medium text-white">{user.phone ?? "—"}</p>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Cash Balance</label>
                <p className="text-xs sm:text-sm font-bold" style={{ color: "#00d4a1" }}>{formatUSD(user.balance)}</p>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] sm:text-xs font-semibold" style={{ color: "#6b7785" }}>Wallet Address</label>
                <p className="text-xs sm:text-sm font-medium text-white truncate">{user.walletAddress ?? "—"}</p>
              </div>
            </div>
          </SectionCard>
        </div>

        {/* Right Column */}
        <div className="space-y-4 sm:space-y-6">
          <SectionCard title="Recent Transactions" icon="mdi:history"
            action={
              <div className="flex items-center gap-2">
                <span className="text-[10px] sm:text-xs font-semibold px-2 py-1 rounded-lg" style={{ background: "#0d1624", color: "#6b7785" }}>
                  {txData?.pagination.total ?? userTx.length} tx
                </span>
                <Link href={`/admin/users/${encodeURIComponent(user._id)}/transactions`} className="text-xs font-semibold text-emerald-300 hover:text-emerald-200">
                  View all
                </Link>
              </div>
            }
          >
            {txLoading ? (
              <div className="flex items-center justify-center py-8 gap-2" style={{ color: "#6b7785" }}>
                <Icon icon="mdi:loading" width={18} className="animate-spin" />
                <span className="text-xs">Loading...</span>
              </div>
            ) : userTx.length > 0 ? (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {userTx.map((tx) => {
                  const typeColor =
                    tx.type === "buy" ? { bg: "rgba(0,212,161,0.12)", text: "#00d4a1" }
                    : tx.type === "sell" ? { bg: "rgba(244,67,54,0.12)", text: "#F44336" }
                    : tx.type === "deposit" ? { bg: "rgba(76,175,80,0.12)", text: "#4CAF50" }
                    : tx.type === "withdraw" ? { bg: "rgba(244,67,54,0.12)", text: "#F44336" }
                    : { bg: "rgba(245,197,24,0.12)", text: "#F5C518" };
                  return (
                    <div key={tx._id} className="flex items-center justify-between p-2 sm:p-3 rounded-lg" style={{ background: "#0d1624" }}>
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <span className="text-[10px] sm:text-xs font-bold px-1.5 sm:px-2 py-0.5 sm:py-1 rounded shrink-0" style={{ background: typeColor.bg, color: typeColor.text }}>
                          {tx.type.toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-white truncate">
                            {tx.reference ?? tx.transactionID ?? "—"}
                          </p>
                          <p className="text-[10px] sm:text-xs" style={{ color: "#6b7785" }}>
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <p className="text-xs sm:text-sm font-bold" style={{ color: tx.type === "withdraw" || tx.type === "sell" ? "#F44336" : "#00d4a1" }}>
                          {tx.type === "withdraw" || tx.type === "sell" ? "-" : "+"}{formatUSD(tx.amount)}
                        </p>
                        <StatusBadge status={tx.status} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-center py-6" style={{ color: "#6b7785" }}>No transactions yet</p>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  </>
);
}
