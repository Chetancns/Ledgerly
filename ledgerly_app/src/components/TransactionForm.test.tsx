import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { getUserAccount } from "@/services/accounts";
import { getUserCategory } from "@/services/category";
import { createTransaction, updateTransaction } from "@/services/transactions";
import TransactionForm from "./TransactionForm";

jest.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ theme: "light" }) }));
jest.mock("@/services/accounts", () => ({ getUserAccount: jest.fn() }));
jest.mock("@/services/category", () => ({ getUserCategory: jest.fn() }));
jest.mock("@/services/transactions", () => ({ createTransaction: jest.fn(), updateTransaction: jest.fn() }));
jest.mock("@/services/ai", () => ({ parseTransaction: jest.fn() }));
jest.mock("./TagInput", () => () => null);
jest.mock("react-hot-toast", () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn(), promise: (request: Promise<unknown>) => request },
}));

let container: HTMLDivElement;
let root: Root;
const onCreated = jest.fn();
const onCancel = jest.fn();

function button(text: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll("button")).find((item) => item.textContent?.trim() === text || item.getAttribute("aria-label") === text);
  if (!found) throw new Error(`Missing button: ${text}`);
  return found;
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

async function select(label: string, value: string) {
  const trigger = document.querySelector<HTMLButtonElement>(`button[aria-label^="${label}:"]`);
  if (!trigger) throw new Error(`Missing picker: ${label}`);
  await click(trigger);
  await click(button(value));
}

async function setAmount(value: string) {
  const input = document.querySelector<HTMLInputElement>("#transaction-amount")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit(label: string) {
  const submitter = button(label);
  await act(async () => {
    container.querySelector("form")!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter }));
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  jest.clearAllMocks();
  jest.mocked(getUserAccount).mockResolvedValue([{ id: "a", name: "Checking" }, { id: "b", name: "Savings" }]);
  jest.mocked(getUserCategory).mockResolvedValue([{ id: "food", name: "Food", type: "expense" }, { id: "pay", name: "Pay", type: "income" }]);
  jest.mocked(createTransaction).mockImplementation(() => Promise.resolve({} as Awaited<ReturnType<typeof createTransaction>>));
  jest.mocked(updateTransaction).mockImplementation(() => Promise.resolve({} as Awaited<ReturnType<typeof updateTransaction>>));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("opens a viewport picker without focusing the keyboard and closes it with Escape", async () => {
  await act(async () => root.render(<TransactionForm onCreated={onCreated} onCancel={onCancel} />));
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-label^="Account:"]')!;
  await click(trigger);
  expect(document.querySelector('[role="dialog"][aria-label="Select account"]')).not.toBeNull();
  expect(document.activeElement?.tagName).not.toBe("INPUT");
  expect(button("Checking")).toBeTruthy();
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(document.querySelector('[role="dialog"][aria-label="Select account"]')).toBeNull();
  expect(onCancel).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(trigger);
});

it("keeps the picker within the visual viewport when the keyboard resizes it", async () => {
  const viewport = Object.assign(new EventTarget(), { offsetTop: 20, offsetLeft: 0, width: 320, height: 600 });
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
  await act(async () => root.render(<TransactionForm onCreated={onCreated} />));
  await click(document.querySelector<HTMLButtonElement>('button[aria-label^="Account:"]')!);
  const overlay = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Select account"]')!.parentElement!;
  expect(overlay.style.height).toBe("600px");
  await act(async () => { viewport.height = 280; viewport.dispatchEvent(new Event("resize")); });
  expect(overlay.style.height).toBe("280px");
  await click(button("Close"));
  Reflect.deleteProperty(window, "visualViewport");
});

it("restores only valid defaults and clears the category when changing type", async () => {
  localStorage.setItem("ledgerly:transactions:lastDefaults", JSON.stringify({ accountId: "a", categoryId: "food" }));
  await act(async () => root.render(<TransactionForm onCreated={onCreated} onCancel={onCancel} />));
  expect(document.querySelector('button[aria-label="Account: Checking"]')).not.toBeNull();
  expect(document.querySelector('button[aria-label="Category: Food"]')).not.toBeNull();
  await click(button("Income"));
  expect(document.querySelector('button[aria-label="Category: Uncategorized"]')).not.toBeNull();
  await setAmount("12.50");
  await submit("Save transaction");
  expect(createTransaction).toHaveBeenCalledWith(expect.objectContaining({ accountId: "a", categoryId: undefined, type: "income", amount: "12.50" }));
});

it("does not restore deleted or wrong-type defaults", async () => {
  localStorage.setItem("ledgerly:transactions:lastDefaults", JSON.stringify({ accountId: "deleted", categoryId: "pay" }));
  await act(async () => root.render(<TransactionForm onCreated={onCreated} />));
  expect(document.querySelector('button[aria-label="Account: Select account"]')).not.toBeNull();
  expect(document.querySelector('button[aria-label="Category: Uncategorized"]')).not.toBeNull();
});

it("keeps the form open with newly saved defaults for another transaction", async () => {
  await act(async () => root.render(<TransactionForm onCreated={onCreated} onCancel={onCancel} />));
  const description = document.querySelector<HTMLInputElement>("#transaction-description")!;
  expect(description).not.toBeNull();
  const date = document.querySelector<HTMLInputElement>("#transaction-date")!;
  expect(date.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(description, "Groceries");
    description.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await select("Account", "Checking");
  await select("Category", "Food");
  await setAmount("15");
  await submit("Save & add another");
  expect(createTransaction).toHaveBeenCalledWith(expect.objectContaining({ description: "Groceries" }));
  expect(onCreated).toHaveBeenCalledWith(true);
  expect(onCancel).not.toHaveBeenCalled();
  expect(document.querySelector<HTMLInputElement>("#transaction-amount")?.value).toBe("");
  expect(document.querySelector<HTMLInputElement>("#transaction-description")?.value).toBe("");
  expect(document.querySelector('button[aria-label="Account: Checking"]')).not.toBeNull();
  expect(document.querySelector('button[aria-label="Category: Food"]')).not.toBeNull();
});

it("requires a different transfer destination and keeps input after a failed save", async () => {
  jest.mocked(createTransaction).mockRejectedValueOnce(new Error("network"));
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => root.render(<TransactionForm onCreated={onCreated} onCancel={onCancel} />));
  await click(button("Transfer"));
  await select("From account", "Checking");
  await click(document.querySelector<HTMLButtonElement>('button[aria-label^="To account:"]')!);
  expect(Array.from(document.querySelectorAll('[role="dialog"] button')).some((item) => item.textContent?.trim() === "Checking")).toBe(false);
  await click(button("Savings (account)"));
  await setAmount("25");
  await submit("Save transaction");
  expect(createTransaction).toHaveBeenCalledWith(expect.objectContaining({ accountId: "a", toAccountId: "b", type: "transfer" }));
  expect(document.querySelector<HTMLInputElement>("#transaction-amount")?.value).toBe("25");
  expect(onCancel).not.toHaveBeenCalled();
  error.mockRestore();
});

it("preserves existing details when editing", async () => {
  await act(async () => root.render(<TransactionForm onCreated={onCreated} onCancel={onCancel} transaction={{
    id: "tx", accountId: "a", categoryId: "food", type: "expense", amount: "20",
    description: "Lunch", transactionDate: "2026-01-02", status: "pending",
  }} />));
  expect(document.querySelector<HTMLInputElement>("#transaction-description")?.value).toBe("Lunch");
  await submit("Save changes");
  expect(updateTransaction).toHaveBeenCalledWith("tx", expect.objectContaining({ categoryId: "food", description: "Lunch", status: "pending" }));
});

it("clears the stored category when an edited transaction becomes uncategorized", async () => {
  await act(async () => root.render(<TransactionForm onCreated={onCreated} onCancel={onCancel} transaction={{
    id: "tx", accountId: "a", categoryId: "food", type: "expense", amount: "20", transactionDate: "2026-01-02",
  }} />));
  await click(button("Income"));
  await submit("Save changes");
  expect(updateTransaction).toHaveBeenCalledWith("tx", expect.objectContaining({ categoryId: null, type: "income" }));
});

it("offers retry when account or category loading fails", async () => {
  jest.mocked(getUserAccount).mockRejectedValueOnce(new Error("offline"));
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => root.render(<TransactionForm onCreated={onCreated} />));
  expect(container.textContent).toContain("Could not load accounts and categories");
  await click(button("Try again"));
  expect(document.querySelector('button[aria-label="Account: Select account"]')).not.toBeNull();
  error.mockRestore();
});
