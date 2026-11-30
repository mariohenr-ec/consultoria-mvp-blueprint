import { describe, expect, it } from "vitest";
import { addEvidenceSchema, evidencePath, removeEvidenceSchema } from "@/lib/evidence";

describe("evidências", () => {
  it("a pasta do arquivo pertence ao usuário e só usa caracteres seguros", () => {
    const p = evidencePath("u1", "Auditoria Q3 (2026)-T1");
    expect(p.startsWith("u1/")).toBe(true);
    expect(p).toMatch(/^u1\/[A-Za-z0-9._-]+\/$/);
  });
  it("recusa arquivos acima de 20 MB e hash inválido", () => {
    const base = { finding_key: "k", file_name: "nf.pdf", storage_path: "u1/k/x", size_bytes: 1000, mime_type: "application/pdf", sha256: "a".repeat(64) };
    expect(addEvidenceSchema.safeParse(base).success).toBe(true);
    expect(addEvidenceSchema.safeParse({ ...base, size_bytes: 21 * 1024 * 1024 }).success).toBe(false);
    expect(addEvidenceSchema.safeParse({ ...base, sha256: "xyz" }).success).toBe(false);
  });
  it("retirada exige motivo", () => {
    expect(removeEvidenceSchema.safeParse({ id: crypto.randomUUID(), reason: "" }).success).toBe(false);
    expect(removeEvidenceSchema.safeParse({ id: crypto.randomUUID(), reason: "arquivo errado" }).success).toBe(true);
  });
});
