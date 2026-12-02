"use client";

import { adminApi } from "@/lib/endpoints";
import { useQuery } from "@tanstack/react-query";
import type { TransactionStatusFilter, TransactionType } from "@/lib/types";

export function useAdminTransactions(page: number = 1, limit: number = 20, type?: TransactionType | "all", status?: TransactionStatusFilter, user?: string) {
  return useQuery({
    queryKey: user
      ? ["admin", "user-transactions", user, page, limit, type, status]
      : ["admin", "transactions", page, limit, type, status],
    queryFn: () => adminApi.transactions.list({page, limit, type, status, user}),
    staleTime: 10 * 1000,
    refetchInterval: 10 * 1000,
  });
}
