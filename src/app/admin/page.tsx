import { SuperAdminView } from "@/components/admin/SuperAdminView";
import { getAdminOverview, listAdminUsers } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/session";

export default async function SuperAdminPage() {
  const admin = await requireAdmin();
  const [overview, { users, total }] = await Promise.all([
    getAdminOverview(),
    listAdminUsers({ page: 1, pageSize: 1000 }),
  ]);

  return (
    <SuperAdminView
      overview={overview}
      users={users}
      totalUsers={total}
      currentAdminId={admin.id}
    />
  );
}
