import { describe, expect, it } from "vitest";
import { extractRecords, mapRecords, sourceKind } from "@/lib/sync";

describe("sincronização", () => {
  it("identifica SAP e SQL Server pelo sistema", () => {
    expect(sourceKind({ type: "ERP", system: "SAP S/4HANA" })).toBe("sap");
    expect(sourceKind({ type: "Banco de dados", system: "SQL Server 2019" })).toBe("sqlserver");
    expect(sourceKind({ type: "API", system: "Totvs" })).toBeNull();
  });
  it("lê respostas OData v2 e v4", () => {
    expect(extractRecords({ d: { results: [{ a: 1 }] } })).toHaveLength(1);
    expect(extractRecords({ value: [{ a: 1 }, { b: 2 }] })).toHaveLength(2);
    expect(() => extractRecords({ foo: 1 })).toThrow();
  });
  it("importa registros válidos e rejeita inválidos", () => {
    const ok = { ID: "T1", Data: "2026-11-01", Descrição: "Compra", Fornecedor: "ACME", Valor: 100, Tipo: "Compra", Categoria: "TI", Cadastrado: "Sim", Aprovado: "Sim", Controle: "Conforme" };
    const r = mapRecords([ok, { ...ok, ID: "T2", Valor: "abc" }]);
    expect(r.transactions).toHaveLength(1);
    expect(r.rejected).toHaveLength(1);
  });
});
