"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { userApi } from "@/lib/endpoints";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    userApi.profile.get().catch(() => { if (active) router.replace("/"); });
    return () => { active = false; };
  }, [router]);

  return <>{children}</>;
}
