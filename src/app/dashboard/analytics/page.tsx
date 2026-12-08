import { XRayView } from "@/components/analytics/XRayView";
import { getDefaultBankroll, getUserBets } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";

export default async function AnalyticsXRayPage() {
  const user = await requireUser();
  const bankroll = await getDefaultBankroll(user.id);

  // Raio-X considera todas as bancas do usuário.
  const bets = await getUserBets(user.id, {
    unitValue: bankroll?.unitValue ?? 0,
  });

  return <XRayView bets={bets} />;
}
