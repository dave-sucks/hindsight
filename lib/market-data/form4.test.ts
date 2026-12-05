/**
 * Who filed a Form 4, and as what (gap g-insider-count), on MP Materials' real filings as EDGAR served them on
 * 2026-12-01 (lib/agent/__fixtures__/mp-form4-2026-12-01.json): its CFO, COO and a director bought Nov 10 to 17.
 */
import fixture from "@/lib/agent/__fixtures__/mp-form4-2026-12-01.json";

jest.mock("@/lib/market-data/sec-filings", () => ({
  ...jest.requireActual("@/lib/market-data/sec-filings"),
  secUserAgent: () => "test",
  loadCompanyList: async () => ({ byTicker: new Map([["MP", { cik: fixture.cik }]]) }),
}));

import { MAX_IN_FLIGHT, form4Owners, loadForm4Owners, ownerRole } from "./form4";

const xml = fixture.xml as Record<string, string>;

describe("a Form 4's reporting owners", () => {
  it("reads MP's CFO, COO and director by their own filings' words", () => {
    expect(form4Owners(xml["0001831686-26-000014"])).toEqual([{ name: "Corbett Ryan", role: "Chief Financial Officer" }]);
    expect(form4Owners(xml["0001832050-26-000010"])).toEqual([{ name: "Rosenthal Michael Stuart", role: "Chief Operating Officer" }]);
    expect(form4Owners(xml["0001031609-26-000009"])).toEqual([{ name: "WEISENBURGER RANDALL J", role: "Director" }]);
  });

  it("joins an officer who also sits on the board, and names a 10% owner", () => {
    expect(ownerRole("<isDirector>1</isDirector><isOfficer>1</isOfficer><officerTitle>Chief Executive Officer</officerTitle>")).toBe("Chief Executive Officer and Director");
    expect(ownerRole("<isDirector>0</isDirector><isTenPercentOwner>1</isTenPercentOwner>")).toBe("10% Owner");
    expect(ownerRole("<isOther>1</isOther><otherText>Member of 13(d) group</otherText>")).toBe("Member of 13(d) group");
    expect(ownerRole("")).toBe("Insider");
  });

  it("lists every owner of a joint filing: a fund filing as three entities", () => {
    const owner = (name: string) => `<reportingOwner><reportingOwnerId><rptOwnerName>${name}</rptOwnerName></reportingOwnerId><reportingOwnerRelationship><isTenPercentOwner>1</isTenPercentOwner></reportingOwnerRelationship></reportingOwner>`;
    const joint = `<ownershipDocument>${owner("Acme Capital LP")}${owner("Acme Capital GP LLC")}${owner("Acme Master Fund Ltd")}</ownershipDocument>`;
    expect(form4Owners(joint).map((o) => o.name)).toEqual(["Acme Capital LP", "Acme Capital GP LLC", "Acme Master Fund Ltd"]);
  });
});

describe("loadForm4Owners", () => {
  it("reads each named filing off EDGAR, by its accession number, and leaves one it can't find out", async () => {
    global.fetch = jest.fn(async (url: string) => {
      const u = String(url);
      const text = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, text: async () => body, json: async () => JSON.parse(body) });
      if (u.includes("/submissions/")) return text(JSON.stringify({ filings: { recent: fixture.recent } }));
      const acc = Object.keys(xml).find((a) => u.includes(`/${a.replace(/-/g, "")}/`));
      return acc ? text(xml[acc]) : text("", false);
    }) as never;
    const owners = await loadForm4Owners("MP", ["0001831686-26-000014", "0001031609-26-000009", "0000000000-26-000000"]);
    expect(owners?.get("0001831686-26-000014")?.[0].role).toBe("Chief Financial Officer");
    expect(owners?.get("0001031609-26-000009")?.[0].role).toBe("Director");
    expect(owners?.has("0000000000-26-000000")).toBe(false);
  });

  it(`reads 20 filings at most ${MAX_IN_FLIGHT} at a time, and reads every one: SEC blocks a client above 10 requests a second`, async () => {
    const accessions = Array.from({ length: 20 }, (_, i) => `0000000001-26-${String(i).padStart(6, "0")}`);
    const recent = { form: accessions.map(() => "4"), accessionNumber: accessions, primaryDocument: accessions.map(() => "form4.xml"), filingDate: accessions.map(() => "2026-11-10") };
    const owner = xml["0001831686-26-000014"];
    let open = 0;
    let most = 0;
    const submissions = JSON.stringify({ filings: { recent } });
    global.fetch = jest.fn(async (url: string): Promise<{ ok: boolean; status: number; text: () => Promise<string>; json: () => Promise<unknown> }> => {
      const u = String(url);
      if (u.includes("/submissions/")) return { ok: true, status: 200, json: async () => JSON.parse(submissions), text: async () => submissions };
      open++;
      most = Math.max(most, open);
      await new Promise((r) => setTimeout(r, 5));
      open--;
      return { ok: true, status: 200, text: async () => owner, json: async () => null };
    }) as never;
    const owners = await loadForm4Owners("MP", accessions);
    expect(most).toBe(MAX_IN_FLIGHT);
    expect(owners?.size).toBe(20);
  });
});
