/**
 * Dados do controlador exibidos em /privacidade e /termos.
 * PREENCHER ANTES DE ABRIR PARA O PÚBLICO: razão social, CNPJ e o e-mail do
 * encarregado (DPO, LGPD art. 41). Enquanto vazios, as páginas mostram o aviso.
 */
export const LEGAL = {
  productName: "Salva Aí Bet",
  controllerName: "", // ex.: "Fulano Tecnologia LTDA"
  controllerDocument: "", // ex.: "CNPJ 00.000.000/0001-00"
  dpoEmail: "", // ex.: "privacidade@seudominio.com.br"
  lastUpdated: "09/12/2026",
} as const;

export function legalContact(): string {
  return LEGAL.dpoEmail || "[e-mail do encarregado a definir]";
}

export function legalController(): string {
  const parts = [LEGAL.controllerName, LEGAL.controllerDocument].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "[razão social e CNPJ a definir]";
}
