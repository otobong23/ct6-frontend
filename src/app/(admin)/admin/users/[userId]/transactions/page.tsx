"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TransactionTypeFilter } from "@/components/TransactionTypeFilter";
import { adminApi } from "@/lib/endpoints";
import { formatTransactionDate, formatUSD } from "@/lib/admin-format";
import type { TransactionStatusFilter, TransactionType } from "@/lib/types";

const PAGE_SIZE = 25;

export default function AdminUserTransactionsPage() {
  const params = useParams();
  const userId = params.userId as string;
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<TransactionType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<TransactionStatusFilter>("all");

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "user-transactions", userId, page, PAGE_SIZE, typeFilter, statusFilter],
    queryFn: () => adminApi.transactions.list({ page, limit: PAGE_SIZE, user: userId, type: typeFilter, status: statusFilter }),
    enabled: !!userId,
  });

  const transactions = data?.data ?? [];
  const pagination = data?.pagination;
  const pageCount = Math.max(1, pagination?.totalPages ?? 1);

  return (
    <main className="space-y-5 p-4 sm:p-6">
      <div>
        <Link href={`/admin/users/${encodeURIComponent(userId)}`} className="text-sm font-semibold text-emerald-300 hover:text-emerald-200">
          ← Back to user
        </Link>
        <header className="mt-4">
          <h1 className="text-xl font-bold text-white sm:text-2xl">User transactions</h1>
          <p className="mt-1 text-sm text-penny-text-muted">All transactions for user {userId}</p>
        </header>
      </div>

      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="user-transactions-type" className="mb-2 block text-xs font-semibold text-penny-text-muted">Filter by type</label>
          <TransactionTypeFilter id="user-transactions-type" value={typeFilter} admin onChange={(value) => { setTypeFilter(value); setPage(1); }} />
        </div>
        <div>
          <label htmlFor="user-transactions-status" className="mb-2 block text-xs font-semibold text-penny-text-muted">Filter by status</label>
          <select
            id="user-transactions-status"
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value as TransactionStatusFilter); setPage(1); }}
            className="w-full rounded-xl border border-[#303b50] bg-[#151d2d] px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error instanceof Error ? error.message : "Could not load user transactions."}</p>}

      <section className="overflow-hidden rounded-2xl border border-[#252f45] bg-[#151d2d]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="bg-[#0d1624] text-xs uppercase tracking-wide text-penny-text-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Transaction</th>
                <th scope="col" className="px-4 py-3">Type</th>
                <th scope="col" className="px-4 py-3 text-right">Amount</th>
                <th scope="col" className="px-4 py-3">Date</th>
                <th scope="col" className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252f45]">
              {isLoading ? (
                <tr><td colSpan={5} className="px-4 py-12 text-center text-penny-text-muted">Loading transactions...</td></tr>
              ) : transactions.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-12 text-center text-penny-text-muted">No transactions found.</td></tr>
              ) : transactions.map((transaction) => (
                <tr key={transaction._id} className="text-white">
                  <td className="px-4 py-3"><p className="font-medium">{transaction.transactionID || transaction._id}</p><p className="mt-0.5 text-xs text-penny-text-muted">{transaction.reference || transaction.note || "—"}</p></td>
                  <td className="px-4 py-3 capitalize">{transaction.type.replaceAll("_", " ")}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatUSD(transaction.amount)}</td>
                  <td className="px-4 py-3 text-penny-text-muted">{formatTransactionDate(transaction.createdAt)}</td>
                  <td className="px-4 py-3"><span className="rounded-full bg-white/5 px-2.5 py-1 text-xs capitalize text-penny-text-muted">{transaction.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer className="flex items-center justify-between border-t border-[#252f45] px-4 py-3 text-sm text-penny-text-muted">
          <span>{pagination ? `${pagination.total.toLocaleString()} transactions · Page ${pagination.page} of ${pageCount}` : `Page ${page}`}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1 || isLoading} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-lg border border-[#303b50] px-3 py-2 text-white disabled:opacity-40">Previous</button>
            <button type="button" disabled={page >= pageCount || isLoading} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} className="rounded-lg border border-[#303b50] px-3 py-2 text-white disabled:opacity-40">Next</button>
          </div>
        </footer>
      </section>
    </main>
  );
}
