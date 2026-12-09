import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { resolveRole } from "@/lib/admin";
import { DashboardShell } from "@/components/dashboard/DashboardShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Checagem real de sessão no servidor (o proxy.ts só olha o cookie).
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/login?next=/dashboard");
  }

  const { user } = session;
  const role = await resolveRole(user);

  return (
    <DashboardShell
      userName={user.name}
      userEmail={user.email}
      linkCode={user.linkCode ?? undefined}
      planStatus={user.planStatus ?? undefined}
      isAdmin={role === "ADMIN"}
    >
      {children}
    </DashboardShell>
  );
}
