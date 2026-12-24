import { render, screen, within } from "@/test/render";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { MobileNavBar } from "./mobile-navbar";

vi.mock("../mobile-stack/use-mobile-stack", () => ({ useMobileStack: () => null }));
vi.mock("@/hooks/use-platform", () => ({
  usePlatform: () => ({ isAndroid: false, isTauri: false }),
}));
vi.mock("@/hooks/use-haptic-feedback", () => ({
  useHapticFeedback: () => ({ triggerHaptic: vi.fn() }),
}));
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;

const item = (title: string) => ({ title, href: `/${title.toLowerCase()}` });

it("shows search on the bar in place of Insights, and opens it", async () => {
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <MobileNavBar
        navigation={{
          primary: ["Dashboard", "Holdings", "Activities", "Insights", "Goals"].map(item),
          secondary: [item("Settings")],
        }}
      />
    </MemoryRouter>,
  );
  const bar = screen.getByRole("navigation");
  expect(
    within(bar)
      .getAllByRole("link")
      .map((link) => link.getAttribute("aria-label")),
  ).toEqual(["Dashboard", "Holdings", "Activities", "Search"]);

  const opened = vi.fn();
  document.addEventListener("keydown", (event) => {
    if (event.key === "k" && event.metaKey) opened();
  });
  within(bar).getByRole("link", { name: "Search" }).click();
  expect(opened).toHaveBeenCalledOnce();
});
