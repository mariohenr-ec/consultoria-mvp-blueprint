import { z } from "zod";
import { findingKey } from "./evidence";

export const reviewStatuses = ["Aberto", "Em revisão", "Aprovado", "Devolvido"] as const;
export type ReviewStatus = (typeof reviewStatuses)[number];
export const reviewActions = ["Enviado para revisão", "Aprovado na revisão", "Devolvido na revisão", "Achado reaberto"] as const;
export type ReviewAction = (typeof reviewActions)[number];

const resultOf: Record<ReviewAction, ReviewStatus> = {
  "Enviado para revisão": "Em revisão", "Aprovado na revisão": "Aprovado", "Devolvido na revisão": "Devolvido", "Achado reaberto": "Aberto",
};
const allowed: Record<ReviewStatus, ReviewAction[]> = {
  "Aberto": ["Enviado para revisão"],
  "Devolvido": ["Enviado para revisão"],
  "Em revisão": ["Aprovado na revisão", "Devolvido na revisão"],
  "Aprovado": ["Achado reaberto"],
};
/** Ações que exigem justificativa escrita. */
export const needsComment = (a: ReviewAction) => a === "Devolvido na revisão" || a === "Achado reaberto";

type Ev = { action: string; actor: string; created_at: string; detail?: string };
/** Estado atual = última ação de revisão da trilha (eventos em qualquer ordem). */
export function reviewState(events: Ev[]) {
  const rev = events.filter(e => (reviewActions as readonly string[]).includes(e.action)).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const last = rev.at(-1);
  const status: ReviewStatus = last ? resultOf[last.action as ReviewAction] : "Aberto";
  const submitter = [...rev].reverse().find(e => e.action === "Enviado para revisão")?.actor ?? null;
  return { status, last: last ?? null, submitter, selfApproved: status === "Aprovado" && !!submitter && submitter === last?.actor };
}

export type ReviewCheck = { ok: true; status: ReviewStatus } | { ok: false; error: string };
export function checkTransition(current: ReviewStatus, action: ReviewAction, comment: string, activeEvidences: number): ReviewCheck {
  if (!allowed[current].includes(action)) return { ok: false, error: `Não é possível "${action}" com o achado ${current.toLowerCase()}.` };
  if (needsComment(action) && comment.trim().length < 3) return { ok: false, error: "Escreva o motivo (mínimo 3 caracteres)." };
  if (action === "Enviado para revisão" && activeEvidences < 1) return { ok: false, error: "Anexe ao menos uma evidência antes de enviar para revisão." };
  return { ok: true, status: resultOf[action] };
}
export const availableActions = (s: ReviewStatus) => allowed[s];

export const reviewSchema = z.object({ finding_key: findingKey, action: z.enum(reviewActions), comment: z.string().trim().max(500).default("") });
