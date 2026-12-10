import { accessDeniedMessage, type Access } from "@/lib/billing/access";
import type { ShellAccess } from "@/components/dashboard/DashboardShell";

/** Reduz o `Access` ao que a sidebar precisa (sem datas cruas nem motivo interno). */
export function toShellAccess(access: Access | null): ShellAccess | undefined {
  if (!access) return undefined;
  return {
    state: access.state,
    daysLeft: access.daysLeft,
    blockedMessage: access.state === "BLOCKED" ? accessDeniedMessage(access, "web") : null,
  };
}
