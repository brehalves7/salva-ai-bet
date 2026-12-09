import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { legalContact, legalController } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Termos de Uso | Salva Aí Bet",
  description: "Regras de uso da plataforma de gestão de banca Salva Aí Bet.",
};

export default function TermsPage() {
  return (
    <LegalPage title="Termos de Uso">
      <p>
        Ao criar uma conta no Salva Aí Bet você concorda com estes termos. Leia também a{" "}
        <Link href="/privacidade" className="text-emerald-400 hover:text-emerald-300">
          Política de Privacidade
        </Link>
        . Fornecedor: <strong>{legalController()}</strong>.
      </p>

      <h2>1. O que é o serviço</h2>
      <p>
        Ferramenta de gestão financeira e análise estatística pessoal de apostas esportivas: registro de bilhetes,
        bancas, unidades, Raio-X, Radar de Jogos e Auditoria de Tipsters. <strong>Não somos casa de apostas</strong>,
        não recebemos nem intermediamos apostas, depósitos ou saques, e não vendemos palpites.
      </p>

      <h2>2. Idade mínima</h2>
      <p>O uso é proibido para menores de 18 anos. Ao se cadastrar você declara ter 18 anos ou mais.</p>

      <h2>3. Sem garantia de resultado</h2>
      <p>
        Estatísticas, aderência, probabilidades e vereditos são informativos e baseados em dados históricos e de
        terceiros, que podem ter atrasos ou erros. Nada no serviço é recomendação de investimento ou garantia de
        lucro. Apostas envolvem risco de perda; jogue com responsabilidade e procure ajuda se perder o controle.
      </p>

      <h2>4. Sua conta</h2>
      <ul>
        <li>Mantenha a senha e o código SAB-XXXX em sigilo: o código liga o WhatsApp/Telegram à sua conta.</li>
        <li>Você é responsável pelos dados que registra e pelo que envia ao bot.</li>
        <li>É proibido tentar acessar dados de outros usuários, automatizar abusos ou contornar limites.</li>
      </ul>

      <h2>5. Plano e teste grátis</h2>
      <p>
        A conta nasce com 7 dias de teste. Depois, criar bilhetes e usar o bot exige plano ativo. Você pode cancelar
        a qualquer momento; o acesso aos dados já registrados continua disponível para exportação.
      </p>

      <h2>6. Encerramento</h2>
      <p>
        Você pode excluir a conta em{" "}
        <Link href="/dashboard/conta" className="text-emerald-400 hover:text-emerald-300">
          Minha conta
        </Link>
        . Podemos suspender contas que violem estes termos ou a lei.
      </p>

      <h2>7. Alterações e contato</h2>
      <p>
        Mudanças relevantes nestes termos serão avisadas no painel. Dúvidas: <strong>{legalContact()}</strong>. Fica
        eleito o foro do domicílio do consumidor.
      </p>
    </LegalPage>
  );
}
