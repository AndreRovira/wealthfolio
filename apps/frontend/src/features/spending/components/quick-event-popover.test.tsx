import { render, screen } from "@/test/render";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { QuickEventPopover } from "./quick-event-popover";

vi.mock("@/hooks/use-platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-platform")>()),
  useIsMobileViewport: () => false,
}));
vi.mock("../hooks/use-spending-events", () => ({
  useSpendingEvents: () => ({
    data: [
      { id: "e-1", name: "Chicago", eventTypeId: "t-1", startDate: "2026-03-01" },
      { id: "e-2", name: "Wedding", eventTypeId: "t-1", startDate: "2026-05-01" },
    ],
    isError: false,
    refetch: vi.fn(),
  }),
  useEventTypes: () => ({
    data: [{ id: "t-1", name: "Trips", color: "#888" }],
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("./event-dialog-provider", () => ({
  useEventDialog: () => ({ openEventDialog: vi.fn() }),
}));
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as typeof ResizeObserver;
HTMLElement.prototype.scrollIntoView ??= () => undefined;

it("opens and searches from letters typed on the field", async () => {
  const onSelect = vi.fn();
  render(<QuickEventPopover onSelect={onSelect} trigger={<button type="button">Open</button>} />);
  const user = userEvent.setup();
  await user.tab();
  expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  await user.keyboard("chi");

  expect(await screen.findByPlaceholderText(/event/i)).toHaveValue("chi");
  expect(screen.queryByText("Wedding")).not.toBeInTheDocument();
  await user.click(screen.getByRole("option", { name: /Chicago/ }));
  expect(onSelect).toHaveBeenCalledWith("e-1");
});
