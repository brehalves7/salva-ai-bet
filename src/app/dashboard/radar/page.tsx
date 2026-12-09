import { RadarView } from "@/components/sports/RadarView";
import { withInsights } from "@/lib/analytics/profile-data";
import { resolveBankrollScope } from "@/lib/queries/bets";
import { requireUser } from "@/lib/session";
import { isSport, listMatches } from "@/lib/sports-providers/service";
import { todayInBrazil } from "@/lib/sports-providers/types";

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

  const [result, scope] = await Promise.all([
    listMatches({ date, sports: sport ? [sport] : undefined }).then((r) =>
      withInsights(user.id, r, { onlyHighMatch })
    ),
    resolveBankrollScope(user.id),
  ]);

  return (
    <RadarView
      result={result}
      sport={sport}
      onlyHighMatch={onlyHighMatch}
      bankrolls={scope.bankrolls}
      defaultBankrollId={scope.defaultForNewBet?.id}
    />
  );
}
