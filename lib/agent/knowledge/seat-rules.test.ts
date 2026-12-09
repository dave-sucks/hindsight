import { signatureSetup } from "./seat-rules";

describe("an analyst's signature playbook", () => {
  it("is the first playbook on its list, which the owner orders (Dave, Dec 9)", () => {
    expect(signatureSetup(["PEAD", "MA_PULLBACK", "EPISODIC_PIVOT"])).toBe("PEAD");
    expect(signatureSetup(["MA_PULLBACK", "PEAD"])).toBe("MA_PULLBACK");
    expect(signatureSetup(["NOT_A_PLAYBOOK", "BASE_BREAKOUT"])).toBe("BASE_BREAKOUT");
  });
});
