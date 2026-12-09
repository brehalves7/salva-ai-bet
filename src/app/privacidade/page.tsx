import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { legalContact, legalController } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Política de Privacidade | Salva Aí Bet",
  description: "Como o Salva Aí Bet trata seus dados pessoais, conforme a LGPD (Lei 13.709/2018).",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Política de Privacidade">
      <p>
        Esta política explica quais dados pessoais o Salva Aí Bet coleta, para quê, com quem compartilha e como
        você exerce seus direitos pela Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>

      <h2>1. Quem é o controlador</h2>
      <p>
        Controlador: <strong>{legalController()}</strong>. Encarregado pelo tratamento de dados (DPO):{" "}
        <strong>{legalContact()}</strong>.
      </p>

      <h2>2. Dados que coletamos</h2>
      <ul>
        <li>
          <strong>Cadastro:</strong> nome, e-mail e senha (guardada só como hash, nunca em texto).
        </li>
        <li>
          <strong>Uso da plataforma:</strong> bancas, bilhetes, seleções, odds, valores apostados, resultados e
          preferências do Perfil do Apostador, que você mesmo informa.
        </li>
        <li>
          <strong>Bot de WhatsApp/Telegram (opcional):</strong> número de telefone ou ID do Telegram, e o conteúdo
          das mensagens que você envia ao bot (texto, print ou áudio do bilhete).
        </li>
        <li>
          <strong>Assinatura:</strong> plano, status, valor e identificadores do gateway de pagamento. Não
          guardamos dados de cartão.
        </li>
        <li>
          <strong>Segurança:</strong> endereço IP, navegador e datas de login das sessões ativas.
        </li>
      </ul>

      <h2>3. Para que usamos e base legal</h2>
      <ul>
        <li>Prestar o serviço de gestão de banca e estatísticas: execução de contrato (art. 7º, V).</li>
        <li>Registrar bilhetes enviados pelo bot: execução de contrato, a pedido seu ao vincular o canal.</li>
        <li>Cobrança e controle do plano: execução de contrato e cumprimento de obrigação legal (art. 7º, II).</li>
        <li>Segurança da conta, prevenção a fraude e logs de acesso: legítimo interesse (art. 7º, IX).</li>
      </ul>
      <p>
        Não vendemos seus dados, não usamos para publicidade de terceiros e não intermediamos apostas, depósitos ou
        saques.
      </p>

      <h2>4. Com quem compartilhamos</h2>
      <p>Só com operadores necessários para o serviço funcionar, sob contrato:</p>
      <ul>
        <li>Hospedagem da aplicação e banco de dados (ex.: Supabase/PostgreSQL).</li>
        <li>Automação de mensagens (n8n) e os apps WhatsApp (Meta) e Telegram, quando você usa o bot.</li>
        <li>Provedor de inteligência artificial que lê o print, áudio ou texto do bilhete enviado ao bot.</li>
        <li>Gateway de pagamento da assinatura.</li>
      </ul>
      <p>
        Alguns desses fornecedores podem processar dados fora do Brasil; nesses casos exigimos garantias
        compatíveis com a LGPD (art. 33). As APIs esportivas (placares e estatísticas) não recebem dados seus.
      </p>

      <h2>5. Por quanto tempo guardamos</h2>
      <p>
        Enquanto sua conta existir. Ao excluir a conta, apagamos cadastro, bancas, bilhetes, seleções, perfil,
        vínculos do bot e histórico de atividade na hora. Registros de pagamento podem ser mantidos pelo prazo
        exigido em lei fiscal (art. 16, I).
      </p>

      <h2>6. Seus direitos</h2>
      <p>
        Em <Link href="/dashboard/conta" className="text-emerald-400 hover:text-emerald-300">Minha conta</Link>{" "}
        você pode, sem pedir a ninguém:
      </p>
      <ul>
        <li>ver e corrigir seu nome (o restante dos dados você edita no próprio painel);</li>
        <li>baixar uma cópia de todos os seus dados em JSON (acesso e portabilidade);</li>
        <li>desvincular o WhatsApp ou o Telegram;</li>
        <li>excluir a conta e todos os dados.</li>
      </ul>
      <p>
        Para os demais direitos do art. 18 (informação sobre compartilhamento, revisão, revogação de consentimento)
        escreva para <strong>{legalContact()}</strong>. Você também pode reclamar à ANPD.
      </p>

      <h2>7. Segurança</h2>
      <p>
        Conexão HTTPS, senhas com hash, isolamento dos dados por usuário em todas as consultas, segredo obrigatório
        nos webhooks e cabeçalhos de segurança no navegador. Se houver incidente que traga risco relevante,
        avisaremos você e a ANPD (art. 48).
      </p>

      <h2>8. Menores de idade</h2>
      <p>O serviço é exclusivo para maiores de 18 anos. Não coletamos dados de menores de forma intencional.</p>

      <h2>9. Cookies</h2>
      <p>
        Usamos só cookies essenciais: o de sessão (login) e o que lembra a banca selecionada. Não há cookies de
        rastreamento ou publicidade.
      </p>
    </LegalPage>
  );
}
