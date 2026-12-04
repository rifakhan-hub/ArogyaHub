import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp, signInAs } from "./render";
import { addFractureCheck, fractureChecks, reports } from "./server";

function addXray() {
  reports.push({
    id: "42",
    title: "Wrist X-ray",
    report_type: "dicom",
    file_name: "wrist.dcm",
    content_type: "application/dicom",
    size: 2048,
    uploaded_at: new Date().toISOString(),
    shared_with: [
      { doctor_id: "10", doctor_name: "Dr. Anjali Mehta", shared_at: new Date().toISOString() },
    ],
  });
}

async function openScan(path: string) {
  const user = userEvent.setup();
  renderApp(path);
  await user.click(await screen.findByRole("button", { name: "Scan details" }));
  const panel = await screen.findByRole("dialog", { name: "Scan Wrist X-ray" });
  return { user, panel };
}

describe("AI fracture check", () => {
  it("lets a patient run a check after agreeing and warns it is not verified", async () => {
    addXray();
    signInAs("patient");
    const { user, panel } = await openScan("/patient/reports");

    const start = await within(panel).findByRole("button", { name: "Check for fractures" });
    expect(start).toBeDisabled();
    await user.click(within(panel).getByRole("checkbox"));
    await user.click(start);

    expect(await within(panel).findByText("Not verified by a doctor")).toBeInTheDocument();
    expect(within(panel).getByText(/AI result, not checked by a doctor/)).toBeInTheDocument();
    expect(within(panel).getByText("The AI thinks there may be a fracture")).toBeInTheDocument();
    expect(within(panel).getByText(/emergency department/)).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Find a bone doctor" })).toHaveAttribute(
      "href",
      "/patient/doctors?specialization=Orthopaedics",
    );
    expect(within(panel).queryByText(/undisplaced distal radius/)).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Agree" })).not.toBeInTheDocument();
  });

  it("shows the patient the doctor's review", async () => {
    addXray();
    addFractureCheck("42", {
      review_status: "disagreed",
      reviewer_name: "Dr. Anjali Mehta",
      doctor_note: "Old healed injury, no new fracture.",
      reviewed_at: new Date().toISOString(),
    });
    signInAs("patient");
    const { panel } = await openScan("/patient/reports");

    expect(
      await within(panel).findByText("Dr. Anjali Mehta disagrees with this AI result"),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/Old healed injury/)).toBeInTheDocument();
    expect(within(panel).queryByText("Not verified by a doctor")).not.toBeInTheDocument();
    expect(within(panel).getByText(/Follow the doctor's advice/)).toBeInTheDocument();
  });

  it("lets the doctor see the details and review the check", async () => {
    addXray();
    signInAs("doctor");
    const { user, panel } = await openScan("/doctor/reports");

    await user.click(await within(panel).findByRole("checkbox"));
    await user.click(within(panel).getByRole("button", { name: "Check for fractures" }));
    expect(
      await within(panel).findByText("Possible undisplaced distal radius fracture."),
    ).toBeInTheDocument();
    expect(within(panel).getByText("zoomed")).toBeInTheDocument();
    await user.type(within(panel).getByLabelText(/Your review/), "Agree, needs a cast");
    await user.click(within(panel).getByRole("button", { name: "Agree" }));

    expect(
      await within(panel).findByText("Dr. Anjali Mehta agrees with this AI result"),
    ).toBeInTheDocument();
    expect(fractureChecks[0].review_status).toBe("agreed");
    expect(fractureChecks[0].doctor_note).toBe("Agree, needs a cast");
  });
});
