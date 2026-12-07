import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp, signInAs } from "./render";
import { addFractureCheck, auditEvents, kbArticles } from "./server";

describe("admin overview", () => {
  it("shows key numbers, what needs attention and recent activity", async () => {
    addFractureCheck("42");
    signInAs("admin");
    renderApp("/admin");

    expect(await screen.findByText("Appointments today")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /AI fracture check not reviewed/ })).toHaveAttribute(
      "href",
      "/admin/ai",
    );
    expect(screen.getByRole("link", { name: /orders not yet confirmed/ })).toBeInTheDocument();
    expect(screen.getByText("Near the limit")).toBeInTheDocument();
    expect(screen.getByText(/Approved Dr. Anjali Mehta/)).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Bookings per day, last 14 days" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AI monitoring" })).toBeInTheDocument();
  });
});

describe("audit log", () => {
  it("filters entries and shows the details of one", async () => {
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/audit");

    expect(await screen.findByText("Approved Dr. Anjali Mehta")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Area"), "patient");
    expect(await screen.findByText("Blocked Rahul Verma")).toBeInTheDocument();
    expect(screen.queryByText("Approved Dr. Anjali Mehta")).not.toBeInTheDocument();

    await user.click(screen.getByText("Blocked Rahul Verma"));
    const panel = await screen.findByRole("dialog", { name: "Audit entry" });
    expect(within(panel).getByText("Abusive messages to doctors")).toBeInTheDocument();
    expect(within(panel).getByText("patient.blocked")).toBeInTheDocument();
  });
});

describe("knowledge base", () => {
  it("lets an admin write, publish and delete an article", async () => {
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/kb");

    await user.click(await screen.findByRole("button", { name: "New article" }));
    let panel = await screen.findByRole("dialog", { name: "New article" });
    await user.type(within(panel).getByLabelText("Title"), "How refunds work");
    await user.selectOptions(within(panel).getByLabelText("Category"), "payments");
    await user.type(within(panel).getByLabelText("Article"), "Short");
    await user.click(within(panel).getByRole("button", { name: "Save draft" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("at least 20 characters");

    await user.type(
      within(panel).getByLabelText("Article"),
      " text: refunds reach your card in 5 to 7 days.",
    );
    await user.click(within(panel).getByRole("button", { name: "Save draft" }));
    panel = await screen.findByRole("dialog", { name: "Edit article" });
    expect(await screen.findByRole("cell", { name: /How refunds work/ })).toBeInTheDocument();
    expect(kbArticles[0].category).toBe("payments");

    await user.click(within(panel).getByRole("button", { name: "Publish" }));
    expect(await within(panel).findByRole("button", { name: "Unpublish" })).toBeInTheDocument();
    expect(kbArticles[0].status).toBe("published");
    expect(within(panel).queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Unpublish" }));
    await user.click(await within(panel).findByRole("button", { name: "Delete" }));
    await user.click(within(panel).getByRole("button", { name: "Delete for good" }));
    await screen.findByText("Article deleted");
    expect(kbArticles).toHaveLength(0);
    expect(auditEvents.map((e) => e.action).slice(0, 3)).toEqual([
      "kb.unpublished",
      "kb.published",
      "kb.created",
    ]);
  });
});

describe("AI monitoring", () => {
  it("shows usage, eval gates and every check with its details", async () => {
    addFractureCheck("42");
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/ai");

    expect(await screen.findByText("75%")).toBeInTheDocument();
    expect(screen.getByText(/waited more than 48 hours/)).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Calls in the last 24 hours" })).toHaveAttribute(
      "aria-valuenow",
      "170",
    );
    expect(await screen.findByText("Gate failed")).toBeInTheDocument();
    expect(screen.getByText(/referral sensitivity 0.6/)).toBeInTheDocument();
    expect(screen.getByText("low confidence negative")).toBeInTheDocument();

    await user.click(await screen.findByText("Priya Sharma"));
    const panel = await screen.findByRole("dialog", { name: /AI check #/ });
    expect(
      await within(panel).findByText("Possible undisplaced distal radius fracture."),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/recorded in the audit log/)).toBeInTheDocument();
  });
});
