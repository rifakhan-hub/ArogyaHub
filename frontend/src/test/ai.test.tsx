import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { renderApp, signInAs } from "./render";
import { aiSuggestions, reports, server } from "./server";

type User = ReturnType<typeof userEvent.setup>;

async function askChat(user: User, question: string) {
  await user.click(await screen.findByRole("button", { name: "Open AI assistant" }));
  const chat = await screen.findByRole("dialog", { name: "AarogyaHub AI assistant" });
  await user.type(within(chat).getByLabelText("Your question"), question);
  await user.click(within(chat).getByRole("button", { name: "Send" }));
  return chat;
}

function addSharedScan() {
  reports.push({
    id: "41",
    title: "CT Chest",
    report_type: "dicom",
    file_name: "chest.dcm",
    content_type: "application/dicom",
    size: 2048,
    uploaded_at: new Date().toISOString(),
    shared_with: [
      { doctor_id: "10", doctor_name: "Dr. Anjali Mehta", shared_at: new Date().toISOString() },
    ],
  });
}

describe("home page chatbot", () => {
  it("answers with AI and recommends doctors to book", async () => {
    const user = userEvent.setup();
    renderApp("/");

    const chat = await askChat(user, "I have an itchy rash for a week");

    expect(
      await within(chat).findByText("A skin specialist can help with an itchy rash."),
    ).toBeInTheDocument();
    const doctors = within(chat).getByRole("list", { name: "Recommended doctors" });
    expect(within(doctors).getByText("Dr. Anjali Mehta")).toBeInTheDocument();
    expect(within(doctors).getByRole("link", { name: "Book Dr. Anjali Mehta" })).toHaveAttribute(
      "href",
      "/patient/doctors?doctor=10",
    );
  });

  it("falls back to the simple rules when AI is not set up", async () => {
    server.use(
      http.post("*/api/v1/ai/chat", () =>
        HttpResponse.json(
          { error: { code: "AI_NOT_CONFIGURED", message: "The AI assistant isn't set up yet." } },
          { status: 503 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp("/");

    const chat = await askChat(user, "I have a skin rash");

    expect(await within(chat).findByText(/a Dermatology doctor can help/)).toBeInTheDocument();
    expect(
      await within(chat).findByRole("link", { name: "Book Dr. Anjali Mehta" }),
    ).toBeInTheDocument();
  });

  it("marks emergencies as urgent", async () => {
    server.use(
      http.post("*/api/v1/ai/chat", () =>
        HttpResponse.json({
          reply: "Please call 112 now.",
          urgent: true,
          specialization: null,
          doctors: [],
        }),
      ),
    );
    const user = userEvent.setup();
    renderApp("/");

    const chat = await askChat(user, "My father has chest pain");

    expect(await within(chat).findByText("Urgent")).toBeInTheDocument();
    expect(within(chat).getByText("Please call 112 now.")).toBeInTheDocument();
    expect(
      within(chat).queryByRole("list", { name: "Recommended doctors" }),
    ).not.toBeInTheDocument();
  });
});

describe("AI prescription draft", () => {
  async function openReport(user: User) {
    signInAs("doctor");
    renderApp("/doctor/appointments");
    await user.click(await screen.findByRole("button", { name: "Report" }));
    return screen.findByRole("dialog", { name: "Consultation report" });
  }

  it("fills the form when the doctor accepts the draft", async () => {
    const user = userEvent.setup();
    const panel = await openReport(user);

    await user.click(
      await within(panel).findByRole("button", { name: "Suggest prescription with AI" }),
    );
    const draft = await within(panel).findByRole("region", { name: "AI prescription draft" });
    expect(within(draft).getByText("Can cause drowsiness")).toBeInTheDocument();

    await user.click(within(draft).getByRole("button", { name: "Accept" }));

    expect(
      within(panel).queryByRole("region", { name: "AI prescription draft" }),
    ).not.toBeInTheDocument();
    const names = within(panel).getAllByLabelText("Name");
    expect(names.map((input) => (input as HTMLInputElement).value)).toContain("Cetirizine");
    expect(within(panel).getByLabelText(/^Advice/)).toHaveValue("Avoid the new soap");
    expect(aiSuggestions[0].status).toBe("accepted");
  });

  it("drops the draft when the doctor rejects it", async () => {
    const user = userEvent.setup();
    const panel = await openReport(user);
    const names = () =>
      within(panel)
        .getAllByLabelText("Name")
        .map((i) => (i as HTMLInputElement).value);
    const before = await waitFor(() => names());

    await user.click(within(panel).getByRole("button", { name: "Suggest prescription with AI" }));
    const draft = await within(panel).findByRole("region", { name: "AI prescription draft" });
    await user.click(within(draft).getByRole("button", { name: "Reject" }));

    expect(
      within(panel).queryByRole("region", { name: "AI prescription draft" }),
    ).not.toBeInTheDocument();
    expect(names()).toEqual(before);
    expect(aiSuggestions[0].status).toBe("rejected");
  });
});

describe("AI scan analysis", () => {
  it("lets the doctor analyse a shared scan and accept the findings", async () => {
    addSharedScan();
    signInAs("doctor");
    const user = userEvent.setup();
    renderApp("/doctor/reports");

    await user.click(await screen.findByRole("button", { name: "Scan details" }));
    const panel = await screen.findByRole("dialog", { name: "Scan CT Chest" });
    expect(await within(panel).findByText("CHEST")).toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Analyse with AI" }));
    expect(await within(panel).findByText("Normal chest CT image")).toBeInTheDocument();
    expect(within(panel).getByText("pending")).toBeInTheDocument();

    await user.click(within(panel).getByRole("button", { name: "Accept" }));
    expect(await within(panel).findByText("accepted")).toBeInTheDocument();
    expect(aiSuggestions[0].status).toBe("accepted");
  });

  it("shows the patient only findings a doctor accepted", async () => {
    addSharedScan();
    aiSuggestions.push(
      {
        id: "900",
        kind: "scan",
        status: "accepted",
        content: {
          findings: ["Clear lungs"],
          impression: "Looks normal",
          confidence: "high",
          limitations: "",
        },
        model: "gemini-2.5-flash",
        doctor_name: "Dr. Anjali Mehta",
        created_at: new Date().toISOString(),
        reviewed_at: new Date().toISOString(),
      },
      {
        id: "901",
        kind: "scan",
        status: "pending",
        content: {
          findings: [],
          impression: "Not reviewed yet",
          confidence: "low",
          limitations: "",
        },
        model: "gemini-2.5-flash",
        doctor_name: "Dr. Anjali Mehta",
        created_at: new Date().toISOString(),
        reviewed_at: null,
      },
    );
    signInAs("patient");
    const user = userEvent.setup();
    renderApp("/patient/reports");

    await user.click(await screen.findByRole("button", { name: "Scan details" }));
    const panel = await screen.findByRole("dialog", { name: "Scan CT Chest" });

    expect(await within(panel).findByText("Looks normal")).toBeInTheDocument();
    expect(
      within(panel).getByText("AI findings, reviewed by Dr. Anjali Mehta"),
    ).toBeInTheDocument();
    expect(within(panel).queryByText("Not reviewed yet")).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: "Analyse with AI" }),
    ).not.toBeInTheDocument();
  });
});
