import { describe, expect, test } from "bun:test";
import { adoptionStatuses, type AdoptionStatus } from "@wasiyuq/validation";
import { AdoptionError } from "../domain/errors";
import { assertAcceptsApplications, assertCanBeChosen, nextOutcome, type Step } from "../domain/process";

const steps: Step[] = ["approve", "reject", "cancel", "complete", "withdraw"];
const attempt = (step: Step, from: AdoptionStatus) => {
  try {
    const { status, closure, pet } = nextOutcome(step, from);
    return [status, closure, pet ?? "unchanged"].join(" ");
  } catch (error) {
    return (error as AdoptionError).code;
  }
};

describe("adoption state machine", () => {
  test("exactly the documented steps exist", () => {
    const allowed = steps.flatMap((step) => adoptionStatuses.map((from) => `${step} ${from}: ${attempt(step, from)}`)).filter((line) => !line.endsWith("CONFLICT"));
    expect(allowed).toEqual([
      "approve pending: approved  in_process",
      "reject pending: rejected team unchanged",
      "cancel approved: cancelled team withheld",
      "complete approved: completed  adopted",
      "withdraw pending: cancelled applicant unchanged",
      "withdraw approved: cancelled applicant withheld",
    ]);
  });

  test("applications need a pet in the catalog, and only one is chosen at a time", () => {
    expect(() => assertAcceptsApplications("available")).not.toThrow();
    for (const status of ["withheld", "in_process", "adopted"] as const) expect(() => assertAcceptsApplications(status)).toThrow(AdoptionError);
    for (const status of ["available", "withheld"] as const) expect(() => assertCanBeChosen(status)).not.toThrow();
    expect(() => assertCanBeChosen("in_process")).toThrow(/otra solicitud aprobada/);
  });
});
