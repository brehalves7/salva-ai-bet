import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard/DashboardShell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Toda rota em /admin exige sessão válida e role ADMIN.
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/login?next=/admin/crm");
  }

  const { user } = session;

  if (user.role !== "ADMIN") {
    redirect("/dashboard");
  }

  return (
    <DashboardShell
      userName={user.name}
      userEmail={user.email}
      linkCode={user.linkCode ?? undefined}
      planStatus={user.planStatus ?? undefined}
      isAdmin
    >
      {children}
    </DashboardShell>
  );
}
