"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@iconify/react";
import { useQuery } from "@tanstack/react-query";
import { adminApi } from "@/lib/endpoints";
import { useAdminUsers } from "@/hooks/queries/useAdminUsers";
import { useToggleUserSuspend } from "@/hooks/queries/useAdminActions";
import type { UserProfile } from "@/lib/types";
import { formatUSD } from "@/lib/admin-format";

type StatusFilter = "all" | "active" | "suspended";
const PAGE_SIZE = 30;

export default function UsersPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const usersQuery = useAdminUsers(page, PAGE_SIZE);
  const searchQuery = useQuery({
    queryKey: ["admin", "users", "search", activeSearch],
    queryFn: () => adminApi.users.search({ keyword: activeSearch }),
    enabled: Boolean(activeSearch),
  });
  const toggleSuspend = useToggleUserSuspend();
  const users: UserProfile[] = activeSearch ? searchQuery.data ?? [] : usersQuery.data?.data ?? [];
  const isLoading = activeSearch ? searchQuery.isLoading : usersQuery.isLoading;
  const currentPage = usersQuery.data?.pagination.page ?? page;
  const totalPages = usersQuery.data?.pagination.totalPages ?? 1;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [processingUserId, setProcessingUserId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const filtered = useMemo(() => {
    return users.filter((u) => {
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && !u.isSuspended) ||
        (statusFilter === "suspended" && u.isSuspended);
      return matchStatus;
    });
  }, [users, statusFilter]);

  const countByStatus = useMemo(() => ({
    all: users.length,
    active: users.filter(u => !u.isSuspended).length,
    suspended: users.filter(u => u.isSuspended).length,
  }), [users]);

  const handleToggleSuspend = async (id: string, currentlySuspended: boolean) => {
    setActionError("");
    setProcessingUserId(id);
    try {
      await toggleSuspend.mutateAsync({ id, isSuspended: !currentlySuspended });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Failed to update the user status.");
    } finally {
      setProcessingUserId(null);
    }
  };

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setActiveSearch(searchInput.trim());
  }

  function clearSearch() {
    setSearchInput("");
    setActiveSearch("");
    setPage(1);
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-white">Users</h1>
        <p className="text-xs sm:text-sm mt-1" style={{ color: "#9aa3b0" }}>
          {isLoading ? "Loading..." : activeSearch ? `${users.length} matching users` : `${(usersQuery.data?.pagination.total ?? users.length).toLocaleString()} users total`}
        </p>
      </div>

      <form onSubmit={submitSearch} className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search users by name, email, or ID</span>
          <Icon icon="mdi:magnify" width={18} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "#6b7785" }} />
          <input type="search" placeholder="Search by name, email, or ID..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm text-white placeholder-penny-text-muted outline-none" style={{ background: "#151d2d", border: "1px solid #252f45" }} />
        </label>
        <button type="submit" className="rounded-xl px-4 text-sm font-semibold" style={{ background: "#00d4a1", color: "#0d1624" }}>Search</button>
        {activeSearch && <button type="button" onClick={clearSearch} className="rounded-xl border px-4 text-sm text-white" style={{ borderColor: "#252f45" }}>Clear</button>}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 gap-3 overflow-x-auto pb-1">
          {(["all", "active", "suspended"] as StatusFilter[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className="shrink-0 px-4 py-2 rounded-xl text-xs font-semibold capitalize"
              style={{
                background: statusFilter === s ? "#00d4a1" : "#151d2d",
                color: statusFilter === s ? "#0d1624" : "#9aa3b0",
                border: statusFilter === s ? "none" : "1px solid #252f45",
              }}
            >
              {s} ({countByStatus[s]})
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-xl px-4 py-2" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
          <span className="text-xs" style={{ color: "#9aa3b0" }}>Total users</span>
          <span className="text-sm font-bold text-white">{isLoading ? "—" : (usersQuery.data?.pagination.total ?? users.length).toLocaleString()}</span>
        </div>
      </div>

      {actionError && (
        <div className="flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-xs font-medium" style={{ background: "rgba(244,67,54,0.1)", border: "1px solid rgba(244,67,54,0.3)", color: "#F44336" }}>
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError("")} className="shrink-0 hover:text-white transition-colors" aria-label="Dismiss error">
            <Icon icon="mdi:close" width={16} />
          </button>
        </div>
      )}

      {(usersQuery.error || searchQuery.error) && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{(usersQuery.error || searchQuery.error) instanceof Error ? (usersQuery.error || searchQuery.error as Error).message : "Could not load users."}</p>}

      <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
        {isLoading ? (
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="rounded-2xl p-5 animate-pulse" style={{ background: "#151d2d", border: "1px solid #252f45" }}>
              <div className="h-12 w-12 rounded-full bg-white/10 mb-4" />
              <div className="h-4 w-24 bg-white/10 rounded mb-2" />
              <div className="h-3 w-16 bg-white/10 rounded" />
            </div>
          ))
        ) : filtered.length === 0 ? (
          <div className="col-span-full text-center py-16 text-penny-text-muted">
            No users found.
          </div>
        ) : (
          filtered.map((user) => {
            const isSuspended = user.isSuspended ?? false;
            const name = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email;
            const initials = `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase() || user.email[0].toUpperCase();

            return (
              <div
                key={user._id}
                className="rounded-xl sm:rounded-2xl p-4 sm:p-5 flex flex-col gap-3 sm:gap-4 transition-all hover:scale-[1.02] cursor-pointer active:scale-0.98"
                style={{ background: "#151d2d", border: "1px solid #252f45" }}
                onClick={() => router.push(`/admin/users/${user._id}`)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <div
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold shrink-0"
                      style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}
                    >
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">{name}</p>
                      <p className="text-[10px] sm:text-xs" style={{ color: "#6b7785" }}>{user.userID}</p>
                    </div>
                  </div>
                  <span
                    className="text-[10px] sm:text-xs font-bold px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full shrink-0"
                    style={{
                      background: isSuspended ? "rgba(245,197,24,0.12)" : "rgba(76,175,80,0.12)",
                      color: isSuspended ? "#F5C518" : "#4CAF50",
                    }}
                  >
                    {isSuspended ? "Suspended" : "Active"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div className="rounded-lg sm:rounded-xl p-2 sm:p-3" style={{ background: "#0d1624" }}>
                    <p className="text-[10px] sm:text-xs mb-0.5" style={{ color: "#6b7785" }}>Balance</p>
                    <p className="text-xs sm:text-sm font-bold" style={{ color: "#00d4a1" }}>
                      {formatUSD(user.balance)}
                    </p>
                  </div>
                  <div className="rounded-lg sm:rounded-xl p-2 sm:p-3" style={{ background: "#0d1624" }}>
                    <p className="text-[10px] sm:text-xs mb-0.5" style={{ color: "#6b7785" }}>Transactions</p>
                    <p className="text-xs sm:text-sm font-bold text-white">{user.transactionCount ?? 0}</p>
                  </div>
                </div>

                <p className="text-xs truncate hidden sm:block" style={{ color: "#9aa3b0" }}>{user.email}</p>

                <div className="flex items-center gap-2 pt-2 sm:pt-2" style={{ borderTop: "1px solid #252f45" }}>
                  <button
                    onClick={(e) =>{ e.stopPropagation(); router.push(`/admin/users/${user._id}`); }}
                    className="flex-1 flex items-center justify-center gap-1 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-semibold transition-colors"
                    style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}
                  >
                    <Icon icon="mdi:eye" width={12} className="sm:w-3.5 sm:h-3.5" />
                    <span className="hidden xs:inline">View</span>
                  </button>
                  <button
                    onClick={(e) =>{ e.stopPropagation(); router.push(`/admin/users/${user._id}`); }}
                    className="flex-1 flex items-center justify-center gap-1 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-semibold transition-colors"
                    style={{ background: "rgba(0,212,161,0.1)", color: "#00d4a1" }}
                  >
                    <Icon icon="mdi:pencil" width={12} className="sm:w-3.5 sm:h-3.5" />
                    <span className="hidden xs:inline">Edit</span>
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); void handleToggleSuspend(user._id, isSuspended); }}
                    disabled={processingUserId === user._id}
                    className="p-1.5 sm:p-2 rounded-lg transition-colors"
                    style={{ background: isSuspended ? "rgba(76,175,80,0.1)" : "rgba(244,67,54,0.1)", color: isSuspended ? "#4CAF50" : "#F44336" }}
                    title={isSuspended ? "Reactivate user" : "Suspend user"}
                  >
                    <Icon icon={processingUserId === user._id ? "mdi:loading" : isSuspended ? "mdi:account-check" : "mdi:block-helper"} width={12} className={processingUserId === user._id ? "sm:w-3.5 sm:h-3.5 animate-spin" : "sm:w-3.5 sm:h-3.5"} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {!activeSearch && totalPages > 1 && (
        <footer className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "#252f45", color: "#9aa3b0" }}>
          <span>Page {currentPage} of {totalPages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border px-3 py-1.5 text-white disabled:opacity-40" style={{ borderColor: "#252f45" }}>Previous</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} className="rounded-lg border px-3 py-1.5 text-white disabled:opacity-40" style={{ borderColor: "#252f45" }}>Next</button>
          </div>
        </footer>
      )}
    </div>
  );
}
