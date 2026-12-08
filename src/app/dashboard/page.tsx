import { DashboardOverview } from "@/components/dashboard/DashboardOverview";
import { getDefaultBankroll, getUserBets } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";
import type { BankrollView } from "@/lib/view-types";

export default async function DashboardOverviewPage() {
  const user = await requireUser();

  const bankroll: BankrollView = (await getDefaultBankroll(user.id)) ?? {
    id: "",
    name: "Banca Principal",
    initialBalance: 0,
    unitValue: 50,
    currency: "BRL",
  };

  const bets = bankroll.id
    ? await getUserBets(user.id, {
        bankrollId: bankroll.id,
        unitValue: bankroll.unitValue,
      })
    : [];

  return <DashboardOverview bankroll={bankroll} bets={bets} />;
}
