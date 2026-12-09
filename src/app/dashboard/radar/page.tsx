import { RadarView } from "@/components/sports/RadarView";
import { withInsights } from "@/lib/analytics/profile-data";
import { getDefaultBankroll } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";
import { isSport, listMatches } from "@/lib/sports-providers/service";
import { todayInBrazil } from "@/lib/sports-providers/types";
import type { BankrollView } from "@/lib/view-types";

const MAX_DAYS_AWAY = 7;

function safeDate(value: string | undefined): string {
  const today = todayInBrazil();
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return today;
  const diff = Math.abs(Date.parse(`${value}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000;
  return Number.isFinite(diff) && diff <= MAX_DAYS_AWAY ? value : today;
}

export default async function RadarPage({ searchParams }: PageProps<"/dashboard/radar">) {
  const user = await requireUser();
  const params = await searchParams;
  const date = safeDate(typeof params.date === "string" ? params.date : undefined);
  const sportParam = typeof params.sport === "string" ? params.sport.toUpperCase() : "";
  const sport = isSport(sportParam) ? sportParam : null;
  const onlyHighMatch = params.onlyHighMatch === "true";

  const [result, bankroll] = await Promise.all([
    listMatches({ date, sports: sport ? [sport] : undefined }).then((r) =>
      withInsights(user.id, r, { onlyHighMatch })
    ),
    getDefaultBankroll(user.id),
  ]);

  const bankrollView: BankrollView = bankroll ?? {
    id: "",
    name: "Banca Principal",
    initialBalance: 0,
    unitValue: 50,
    currency: "BRL",
  };

  return <RadarView result={result} sport={sport} onlyHighMatch={onlyHighMatch} bankroll={bankrollView} />;
}
