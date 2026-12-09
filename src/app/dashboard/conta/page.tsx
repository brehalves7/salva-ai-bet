import prisma from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { AccountPrivacyView } from "@/components/account/AccountPrivacyView";

/** Mostra só o fim do telefone (o número completo não precisa ir para o navegador). */
function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  return `•••• ${phone.slice(-4)}`;
}

export default async function AccountPage() {
  const sessionUser = await requireUser();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: sessionUser.id },
    select: {
      name: true,
      email: true,
      role: true,
      whatsappPhone: true,
      telegramId: true,
      createdAt: true,
      _count: { select: { bets: true, bankrolls: true } },
    },
  });

  return (
    <AccountPrivacyView
      name={user.name}
      email={user.email}
      isAdmin={user.role === "ADMIN"}
      whatsapp={maskPhone(user.whatsappPhone)}
      telegramLinked={Boolean(user.telegramId)}
      createdAt={user.createdAt.toISOString()}
      betCount={user._count.bets}
      bankrollCount={user._count.bankrolls}
    />
  );
}
