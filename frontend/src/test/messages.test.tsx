import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp, signInAs } from "./render";
import { chatKey, chats } from "./server";

const PRIYA_AND_MEHTA = chatKey("2", "10");

describe("patient messages", () => {
  it("lists the booked doctor and sends a message", async () => {
    signInAs("patient");
    const user = userEvent.setup();
    renderApp("/patient/messages");

    const list = within(await screen.findByRole("list", { name: "Conversations" }));
    expect(list.getByText("No messages yet")).toBeInTheDocument();
    await user.click(list.getByText("Dr. Anjali Mehta"));

    const chat = within(await screen.findByRole("region", { name: "Chat with Dr. Anjali Mehta" }));
    expect(await chat.findByText("No messages yet. Say hello.")).toBeInTheDocument();
    await user.type(chat.getByLabelText("Message"), "Is the cream safe to use daily?{Enter}");

    expect(await chat.findByText("Is the cream safe to use daily?")).toBeInTheDocument();
    expect(chats[PRIYA_AND_MEHTA].map((m) => [m.sender, m.body])).toEqual([
      ["patient", "Is the cream safe to use daily?"],
    ]);
  });

  it("opens a doctor's chat from the appointments page", async () => {
    signInAs("patient");
    const user = userEvent.setup();
    renderApp("/patient/appointments");

    const [link] = await screen.findAllByRole("link", { name: "Message Dr. Anjali Mehta" });
    await user.click(link);
    expect(
      await screen.findByRole("region", { name: "Chat with Dr. Anjali Mehta" }),
    ).toBeInTheDocument();
  });
});

describe("doctor messages", () => {
  it("shows chats with unread counts and lets the doctor reply", async () => {
    chats[PRIYA_AND_MEHTA] = [
      {
        id: "500",
        sender: "patient",
        body: "The rash is better now",
        created_at: new Date().toISOString(),
        read: false,
      },
    ];
    signInAs("doctor");
    const user = userEvent.setup();
    renderApp("/doctor/messages");

    const list = within(await screen.findByRole("list", { name: "Conversations" }));
    expect(list.getAllByRole("listitem")).toHaveLength(1);
    expect(list.getByLabelText("1 unread")).toBeInTheDocument();
    await user.click(list.getByText("Priya Sharma"));

    const chat = within(await screen.findByRole("region", { name: "Chat with Priya Sharma" }));
    expect(await chat.findByText("The rash is better now")).toBeInTheDocument();
    expect(chats[PRIYA_AND_MEHTA][0].read).toBe(true);

    await user.type(chat.getByLabelText("Message"), "Good. Keep using it for a week.");
    await user.click(chat.getByRole("button", { name: "Send" }));
    expect(await chat.findByText("Good. Keep using it for a week.")).toBeInTheDocument();
    expect(chats[PRIYA_AND_MEHTA].at(-1)?.sender).toBe("doctor");
  });

  it("lists attended patients and starts a new chat", async () => {
    signInAs("doctor");
    const user = userEvent.setup();
    renderApp("/doctor/messages");

    expect(await screen.findByText("No chats yet")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Attended/ }));

    const list = within(await screen.findByRole("list", { name: "Conversations" }));
    expect(list.getAllByRole("listitem")).toHaveLength(1);
    expect(list.getByText(/^Last visit/)).toBeInTheDocument();
    await user.click(list.getByText("Priya Sharma"));

    const chat = within(await screen.findByRole("region", { name: "Chat with Priya Sharma" }));
    await user.type(chat.getByLabelText("Message"), "How are you feeling?{Enter}");
    expect(await chat.findByText("How are you feeling?")).toBeInTheDocument();
  });
});
