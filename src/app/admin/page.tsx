import { SuperAdminView } from "@/components/admin/SuperAdminView";
import { listAllProducts } from "@/lib/catalog";
import { getAdminOverview, listAdminUsers } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/session";

export default async function SuperAdminPage() {
  const admin = await requireAdmin();
  // Overview e lista rodam a varredura D+1 antes de ler (bloqueia quem venceu ontem).
  const overview = await getAdminOverview();
  const [{ users, total }, products] = await Promise.all([
    listAdminUsers({ page: 1, pageSize: 1000 }),
    listAllProducts(),
  ]);

  return (
    <SuperAdminView
      overview={overview}
      users={users}
      totalUsers={total}
      products={products}
      currentAdminId={admin.id}
    />
  );
}
