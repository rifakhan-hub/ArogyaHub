import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp, signInAs } from "./render";
import { APP_CODE, BACKUP_CODES, PASSWORD, users } from "./server";

async function securityCard() {
  return within(await screen.findByRole("region", { name: "Two-step sign-in" }));
}

describe("two-step sign-in", () => {
  it("lets a patient turn it on from their profile", async () => {
    signInAs("patient");
    const user = userEvent.setup();
    renderApp("/patient/profile");
    const card = await securityCard();

    expect(await card.findByText("Off")).toBeInTheDocument();
    await user.click(card.getByRole("button", { name: /turn on two-step sign-in/i }));
    expect(await card.findByAltText("QR code for your authenticator app")).toBeInTheDocument();

    await user.type(card.getByLabelText("Authenticator code, digit 1 of 6"), "000000");
    expect(await card.findByText("That code doesn't match.")).toBeInTheDocument();
    await user.type(card.getByLabelText("Authenticator code, digit 1 of 6"), APP_CODE);

    expect(
      await card.findByRole("heading", { name: "Save your backup codes" }),
    ).toBeInTheDocument();
    expect(card.getByText(BACKUP_CODES[0])).toBeInTheDocument();
    expect(await card.findByText("On")).toBeInTheDocument();
  });

  it("lets a patient turn it off with their password and a code", async () => {
    signInAs("patient");
    users[1].mfa_enabled = true;
    const user = userEvent.setup();
    renderApp("/patient/profile");
    const card = await securityCard();

    await user.click(await card.findByRole("button", { name: "Turn off" }));
    await user.type(card.getByLabelText("Password"), "wrong");
    await user.type(card.getByLabelText(/code from your app/i), APP_CODE);
    await user.click(card.getByRole("button", { name: "Turn off" }));
    expect(await card.findByText("That password isn't right.")).toBeInTheDocument();

    await user.clear(card.getByLabelText("Password"));
    await user.type(card.getByLabelText("Password"), PASSWORD);
    await user.click(card.getByRole("button", { name: "Turn off" }));
    expect(
      await card.findByRole("button", { name: /turn on two-step sign-in/i }),
    ).toBeInTheDocument();
  });

  it("does not let a doctor turn it off", async () => {
    signInAs("doctor");
    renderApp("/doctor/profile");
    const card = await securityCard();

    expect(await card.findByText(/doctors have to keep two-step sign-in on/i)).toBeInTheDocument();
    expect(card.queryByRole("button", { name: "Turn off" })).not.toBeInTheDocument();
  });

  it("makes a doctor without it set it up before using the portal", async () => {
    signInAs("doctor");
    users[3].mfa_enabled = false;
    const user = userEvent.setup();
    renderApp("/doctor");

    expect(await screen.findByRole("heading", { name: "Secure your account" })).toBeInTheDocument();
    await user.click(await screen.findByLabelText("Authenticator code, digit 1 of 6"));
    await user.paste(APP_CODE);

    expect(
      await screen.findByRole("heading", { name: "Save your backup codes" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /continue to my portal/i }));
    expect(await screen.findByRole("heading", { name: /welcome, dr/i })).toBeInTheDocument();
  });
});

describe("code boxes", () => {
  it("moves back with backspace", async () => {
    signInAs("doctor");
    users[3].mfa_enabled = false;
    const user = userEvent.setup();
    renderApp("/doctor");

    const first = await screen.findByLabelText("Authenticator code, digit 1 of 6");
    await user.type(first, "12");
    expect(screen.getByLabelText("Authenticator code, digit 3 of 6")).toHaveFocus();
    await user.keyboard("{Backspace}");
    expect(screen.getByLabelText("Authenticator code, digit 2 of 6")).toHaveValue("");
    expect(screen.getByLabelText("Authenticator code, digit 2 of 6")).toHaveFocus();
    expect(first).toHaveValue("1");
  });
});
