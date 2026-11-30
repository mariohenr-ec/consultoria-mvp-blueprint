import { describe, expect, it } from "vitest";
import { checkTransition, reviewState } from "@/lib/review";

const ev = (action: string, actor: string, t: string) => ({ action, actor, created_at: `2026-11-30T10:0${t}:00Z` });
describe("revisão e aprovação", () => {
  it("achado sem revisão começa Aberto e ignora outros eventos", () => {
    expect(reviewState([ev("Evidência anexada", "a", "1")]).status).toBe("Aberto");
  });
  it("exige evidência para enviar à revisão", () => {
    expect(checkTransition("Aberto", "Enviado para revisão", "", 0).ok).toBe(false);
    expect(checkTransition("Aberto", "Enviado para revisão", "", 1)).toEqual({ ok: true, status: "Em revisão" });
  });
  it("devolver exige motivo", () => {
    expect(checkTransition("Em revisão", "Devolvido na revisão", "", 1).ok).toBe(false);
    expect(checkTransition("Em revisão", "Devolvido na revisão", "Falta NF", 1).ok).toBe(true);
  });
  it("não aprova o que não está em revisão", () => {
    expect(checkTransition("Aberto", "Aprovado na revisão", "", 1).ok).toBe(false);
  });
  it("estado vem da última ação e sinaliza autoaprovação", () => {
    const s = reviewState([ev("Aprovado na revisão", "a@x", "3"), ev("Enviado para revisão", "a@x", "2")]);
    expect(s.status).toBe("Aprovado");
    expect(s.selfApproved).toBe(true);
    expect(reviewState([ev("Enviado para revisão", "a@x", "1"), ev("Aprovado na revisão", "b@x", "2")]).selfApproved).toBe(false);
  });
});
