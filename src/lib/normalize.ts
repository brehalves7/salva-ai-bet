const CLUB_SUFFIXES_REGEX =
  /(?:^|\s)(?:f\.?c\.?|c\.?f\.?|e\.?c\.?|s\.?c\.?|a\.?c\.?|r\.?c\.?|c\.?r\.?|a\.?d\.?)(?=\s|$)/gi;

/**
 * Normaliza nomes de times e jogadores para agregação estatística no Raio-X:
 * - converte para minúsculas
 * - remove acentos e sinais diacríticos
 * - remove sufixos/siglas comuns de clubes (FC, CF, EC, SC, AC, etc.)
 * - colapsa espaços duplicados
 */
export function normalizeEntityName(value?: string | null): string {
  if (!value) return "";

  const withoutAccents = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const withoutSuffixes = withoutAccents
    .replace(CLUB_SUFFIXES_REGEX, " ")
    .replace(/\s+/g, " ")
    .trim();

  return withoutSuffixes;
}

/**
 * Versão anulável de normalizeEntityName para persistência opcional em colunas do banco.
 */
export function normalizeNullableEntityName(
  value?: string | null
): string | null {
  const normalized = normalizeEntityName(value);
  return normalized.length > 0 ? normalized : null;
}
