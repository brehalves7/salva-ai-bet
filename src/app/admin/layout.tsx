import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { resolveRole } from "@/lib/admin";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { getUserAccess } from "@/lib/billing/server";
import { toShellAccess } from "@/lib/billing/shell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Toda rota em /admin exige sessão válida e role ADMIN (ou e-mail em ADMIN_EMAIL).
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/login?next=/admin");
  }

  const { user } = session;

  if ((await resolveRole(user)) !== "ADMIN") {
    redirect("/dashboard");
  }

  return (
    <DashboardShell
      userName={user.name}
      userEmail={user.email}
      linkCode={user.linkCode ?? undefined}
      access={toShellAccess(await getUserAccess(user.id))}
      isAdmin
    >
      {children}
    </DashboardShell>
  );
}
