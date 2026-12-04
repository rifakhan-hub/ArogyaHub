import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pharmacy, PharmacyRegisterInput } from "@/api/types";
import { renderApp, signInAs } from "./render";
import { partners, server } from "./server";

vi.mock("@/features/public/PharmacyMap", () => ({
  default: ({
    pharmacies: pins,
    selectedId,
  }: {
    pharmacies: Pharmacy[];
    selectedId: string | null;
  }) => (
    <p>
      Map with {pins.length} pins{selectedId ? `, showing ${selectedId}` : ""}
    </p>
  ),
}));

const PASSWORD = "Strong-pass-123";

function allowLocation() {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok: PositionCallback) =>
        ok({ coords: { latitude: 30.73331, longitude: 76.77945 } } as GeolocationPosition),
    },
  });
}

function blockLocation() {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (_ok: PositionCallback, fail: PositionErrorCallback) =>
        fail({ code: 1 } as GeolocationPositionError),
    },
  });
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "geolocation");
});

async function locator() {
  return within(await screen.findByRole("region", { name: "Find a pharmacy near you" }));
}

describe("pharmacy locator", () => {
  it("is linked from the navbar next to the medicine shop", async () => {
    renderApp("/");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    expect(nav.getByRole("link", { name: "Pharmacies" })).toHaveAttribute("href", "/#pharmacies");
    expect(nav.getByRole("link", { name: "Medicines" })).toHaveAttribute("href", "/medicines");
  });

  it("shows partner pharmacies before you search", async () => {
    renderApp("/");
    const section = await locator();
    expect(await section.findByText("1 pharmacy partnered with AarogyaHub")).toBeInTheDocument();
    expect(section.getByText("Map with 1 pins")).toBeInTheDocument();
  });

  it("shows live nearby pharmacies with status, rating and links", async () => {
    allowLocation();
    const user = userEvent.setup();
    renderApp("/");
    const section = await locator();

    await user.click(section.getByRole("button", { name: "Use my location" }));
    expect(await section.findByText("3 pharmacies within 5 km of you")).toBeInTheDocument();

    const cards = within(section.getByRole("list", { name: "Pharmacies" })).getAllByRole(
      "listitem",
    );
    const partner = within(cards[0]);
    expect(partner.getByText("Care Plus Pharmacy")).toBeInTheDocument();
    expect(partner.getByText("0.4 km")).toBeInTheDocument();
    expect(partner.getByText("Open now")).toBeInTheDocument();
    expect(partner.getByText("Delivers · ₹30")).toBeInTheDocument();
    expect(partner.getByRole("link", { name: /Order medicines/ })).toHaveAttribute(
      "href",
      "/medicines?pharmacy=70&name=Care%20Plus%20Pharmacy",
    );

    const google = within(cards[1]);
    expect(google.getByText("4.2")).toBeInTheDocument();
    expect(google.getByText("Hours not listed")).toBeInTheDocument();
    expect(google.getByRole("link", { name: "Open City Chemist in Google Maps" })).toHaveAttribute(
      "href",
      "https://maps.google.com/?q=g-71",
    );
    expect(google.queryByRole("link", { name: /Order medicines/ })).not.toBeInTheDocument();
    expect(within(cards[2]).getByText("Today: Open 24 hours")).toBeInTheDocument();

    await user.click(partner.getByRole("button", { name: "Show Care Plus Pharmacy on the map" }));
    expect(section.getByText("Map with 3 pins, showing partner-70")).toBeInTheDocument();
  });

  it("filters by open now and online ordering", async () => {
    allowLocation();
    const user = userEvent.setup();
    renderApp("/");
    const section = await locator();
    await user.click(section.getByRole("button", { name: "Use my location" }));
    const list = await section.findByRole("list", { name: "Pharmacies" });

    await user.click(section.getByRole("button", { name: "Open now" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    await user.click(section.getByRole("button", { name: "Order online" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  });

  it("searches an area", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const section = await locator();
    await user.type(section.getByPlaceholderText("Search area, city or pincode"), "night");
    expect(await section.findByText("1 pharmacy for “night”")).toBeInTheDocument();
  });

  it("explains when location is blocked", async () => {
    blockLocation();
    const user = userEvent.setup();
    renderApp("/");
    const section = await locator();
    await user.click(section.getByRole("button", { name: "Use my location" }));
    expect(section.getByRole("alert")).toHaveTextContent("Location access is blocked");
  });
});

describe("pharmacy sign-up and approval", () => {
  it("registers a pharmacy for review", { timeout: 60_000 }, async () => {
    allowLocation();
    let sent: PharmacyRegisterInput | undefined;
    server.use(
      http.post("*/api/v1/auth/register/pharmacy", async ({ request }) => {
        sent = (await request.json()) as PharmacyRegisterInput;
        return HttpResponse.json({ id: "75" }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/register?role=pharmacy");
    const card = within(await screen.findByRole("region", { name: "I'm a pharmacy" }));

    await user.click(card.getByRole("button", { name: "Register pharmacy" }));
    expect(card.getByText("Enter the pharmacy's phone number")).toBeInTheDocument();
    expect(card.getByText("Set the shop's location on the map")).toBeInTheDocument();

    await user.type(card.getByLabelText("Full name"), "Ramesh Kumar");
    await user.type(card.getByLabelText("Email"), "shop@example.com");
    await user.type(card.getByLabelText(/Phone/), "+919800000044");
    await user.type(card.getByLabelText("Password"), PASSWORD);
    await user.type(card.getByLabelText("Confirm password"), PASSWORD);
    await user.type(card.getByLabelText("Pharmacy name"), "Lake View Chemists");
    await user.type(card.getByLabelText("Drug licence number"), "PB-CHD-20B-77");
    await user.type(card.getByLabelText("Shop address"), "Booth 4, Sector 42");
    await user.type(card.getByLabelText("City"), "Chandigarh");
    await user.type(card.getByLabelText("Pincode"), "160036");
    await user.click(card.getByRole("button", { name: "Use my location" }));
    await user.clear(card.getByLabelText("Delivery fee (₹)"));
    await user.type(card.getByLabelText("Delivery fee (₹)"), "25");
    await user.click(card.getByRole("button", { name: "Register pharmacy" }));

    expect(await card.findByText("Pharmacy sent for review")).toBeInTheDocument();
    expect(sent).toMatchObject({
      name: "Ramesh Kumar",
      phone: "+919800000044",
      pharmacy_name: "Lake View Chemists",
      pharmacy_city: "Chandigarh",
      latitude: 30.73331,
      opens_at: "09:00",
      delivery_fee: 25,
    });
  });

  it("lets an admin approve a pharmacy", async () => {
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/pharmacies");

    await user.click(await screen.findByText("Lake Pharmacy"));
    const panel = await screen.findByRole("dialog", { name: "Review Lake Pharmacy" });
    expect(within(panel).getByText("PB-CHD-73")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("Approved Lake Pharmacy")).toBeInTheDocument();
    expect(partners[1].verification_status).toBe("verified");
  });

  it("lets an admin add a partner pharmacy", { timeout: 60_000 }, async () => {
    allowLocation();
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/pharmacies");

    await user.click(await screen.findByRole("button", { name: "Add pharmacy" }));
    const panel = within(await screen.findByRole("dialog", { name: "Add a partner pharmacy" }));
    await user.type(panel.getByLabelText("Full name"), "Sunita Rao");
    await user.type(panel.getByLabelText("Email"), "green@example.com");
    await user.type(panel.getByLabelText(/Phone/), "+919800000055");
    await user.type(panel.getByLabelText("Password"), PASSWORD);
    await user.type(panel.getByLabelText("Confirm password"), PASSWORD);
    await user.type(panel.getByLabelText("Pharmacy name"), "Green Cross Pharmacy");
    await user.type(panel.getByLabelText("Drug licence number"), "PB-CHD-20B-99");
    await user.type(panel.getByLabelText("Shop address"), "SCO 5, Sector 35-C");
    await user.type(panel.getByLabelText("City"), "Chandigarh");
    await user.type(panel.getByLabelText("Pincode"), "160022");
    await user.click(panel.getByRole("button", { name: "Use my location" }));
    await user.click(panel.getByRole("button", { name: "Add pharmacy" }));

    expect(
      await screen.findByText("Green Cross Pharmacy is now a partner pharmacy."),
    ).toBeInTheDocument();
    expect(partners.at(-1)).toMatchObject({
      name: "Green Cross Pharmacy",
      verification_status: "verified",
    });
  });

  it("asks for a reason before rejecting", async () => {
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/pharmacies");

    await user.click(await screen.findByText("Lake Pharmacy"));
    const panel = await screen.findByRole("dialog", { name: "Review Lake Pharmacy" });
    await user.click(within(panel).getByRole("button", { name: "Reject" }));
    await user.click(within(panel).getByRole("button", { name: "Confirm rejection" }));
    expect(within(panel).getByRole("alert")).toHaveTextContent("at least 10 characters");
    expect(partners[1].verification_status).toBe("pending");
  });

  it("shows a pending pharmacy its review screen", async () => {
    partners[0].verification_status = "pending";
    signInAs("pharmacy");
    renderApp("/pharmacy");
    expect(
      await screen.findByRole("heading", { name: "Your pharmacy is under review" }),
    ).toBeInTheDocument();
  });
});
