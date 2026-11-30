import { describe, expect, it } from "vitest";
import { compareInvoice, validCnpj, type ExtractedInvoice } from "@/lib/invoice";

const inv: ExtractedInvoice = { is_invoice: true, invoice_number: "123", issuer_name: "ACME Comércio Ltda", issuer_cnpj: "11222333000181", issue_date: "2026-10-01", total_value: 1000, confidence: "alta", notes: "" };
const pay = { value: 1000, date: "2026-10-10", supplier: "ACME" };
const now = new Date("2026-11-30");

describe("conferência de nota fiscal", () => {
  it("valida dígitos do CNPJ", () => {
    expect(validCnpj("11.222.333/0001-81")).toBe(true);
    expect(validCnpj("11.222.333/0001-80")).toBe(false);
    expect(validCnpj("11111111111111")).toBe(false);
  });
  it("confere quando valor, data, CNPJ e fornecedor batem", () => {
    expect(compareInvoice(inv, pay, now).verdict).toBe("Confere");
  });
  it("tolera até 1% de diferença no valor e diverge acima disso", () => {
    expect(compareInvoice({ ...inv, total_value: 1009 }, pay, now).verdict).toBe("Confere");
    expect(compareInvoice({ ...inv, total_value: 1050 }, pay, now).verdict).toBe("Divergente");
  });
  it("nota emitida depois do pagamento é divergente", () => {
    expect(compareInvoice({ ...inv, issue_date: "2026-10-20" }, pay, now).verdict).toBe("Divergente");
  });
  it("CNPJ inválido é divergente; dado ausente pede revisão", () => {
    expect(compareInvoice({ ...inv, issuer_cnpj: "11222333000180" }, pay, now).verdict).toBe("Divergente");
    expect(compareInvoice({ ...inv, issuer_cnpj: "" }, pay, now).verdict).toBe("Revisar");
  });
});
