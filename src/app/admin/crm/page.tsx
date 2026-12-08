import { CrmView } from "@/components/admin/CrmView";
import { getCrmSubscribers } from "@/lib/queries/crm";
import { requireAdmin } from "@/lib/session";

export default async function AdminCrmPage() {
  await requireAdmin();
  const subscribers = await getCrmSubscribers();

  return <CrmView subscribers={subscribers} />;
}
