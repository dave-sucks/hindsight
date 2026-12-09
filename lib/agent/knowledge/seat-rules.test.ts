import { signatureSetup } from "./seat-rules";

describe("an analyst's signature playbook", () => {
  it("is the first playbook on its list, which the owner orders (Dave, Dec 9)", () => {
    expect(signatureSetup(["PEAD", "REPORT_WATCH", "EPISODIC_PIVOT"])).toBe("PEAD");
    expect(signatureSetup(["REPORT_WATCH", "PEAD"])).toBe("REPORT_WATCH");
    expect(signatureSetup(["NOT_A_PLAYBOOK", "LEADER_WATCH"])).toBe("LEADER_WATCH");
  });
});
