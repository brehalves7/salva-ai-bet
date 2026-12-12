import type { BetStatus, MarketCategory } from "@prisma/client";

/** Tipos compartilhados (servidor e painel) da leitura de bilhete por imagem. */

export const BET_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type BetImageType = (typeof BET_IMAGE_TYPES)[number];

/** Limite da API de visão por imagem. */
export const BET_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export type NbaStat =
  | "POINTS"
  | "REBOUNDS"
  | "ASSISTS"
  | "THREES"
  | "PRA"
  | "PTS_REB"
  | "PTS_AST"
  | "REB_AST"
  | "STEALS"
  | "BLOCKS"
  | "OTHER";

export interface ExtractedLeg {
  sport: "FOOTBALL" | "NBA" | "OTHER";
  /** Valor gravado em `BetSelection.sport` ("Futebol", "Basquete", "Outro"). */
  sportLabel: string;
  league: string | null;
  matchName: string;
  homeTeam: string | null;
  awayTeam: string | null;
  teamName: string | null;
  playerName: string | null;
  marketCategory: MarketCategory;
  market: string;
  nbaStat: NbaStat | null;
  direction: "OVER" | "UNDER" | "EXACT" | null;
  line: number | null;
  odd: number | null;
  status: Extract<BetStatus, "PENDING" | "GREEN" | "RED" | "VOID">;
}

export interface ExtractedBetDraft {
  isBetTicket: boolean;
  bookmaker: string | null;
  stake: number | null;
  totalOdd: number | null;
  isBetBuilder: boolean;
  legs: ExtractedLeg[];
  /** Avisos da leitura (campo ilegível, bilhete cortado...). */
  warnings: string[];
  /** Campos obrigatórios que o usuário ainda precisa completar. */
  missing: string[];
  partial: boolean;
}
