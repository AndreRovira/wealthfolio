import type { TFunction } from "i18next";
import { useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Icons,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SheetScreen,
  SheetScreenTrigger,
  useInSheetNavigation,
} from "@wealthfolio/ui";

import { AccountTypeIconTile } from "@/components/account-type-icon";
import { PORTFOLIO_ACCOUNT_TYPE } from "@/lib/constants";

export interface AccountPickerOption {
  value: string;
  label: string;
  currency?: string;
  accountType?: string;
  /** The account's group; accounts without one sit under their type. */
  group?: string | null;
  /** Extra attributes for the option, such as test hooks. */
  itemProps?: Record<`data-${string}`, string>;
}

const TYPE_LABEL_KEYS: Record<string, string> = {
  [PORTFOLIO_ACCOUNT_TYPE]: "common:component.account_type_portfolio",
  SECURITIES: "common:component.account_type_securities",
  CASH: "common:component.account_type_cash",
  CREDIT_CARD: "common:component.account_type_credit_card",
  CRYPTOCURRENCY: "common:component.account_type_cryptocurrency",
};

/** An account type's name, as account lists head their groups. */
export function accountTypeLabel(t: TFunction, accountType: string): string {
  return t(TYPE_LABEL_KEYS[accountType] ?? "common:component.account_type_other");
}

/**
 * Fork: the one account field of every form. Accounts sit under their group, in
 * the order they come, with their type icon and currency; a long list is
 * searched by typing. On a computer it opens as a popover, in a phone form's
 * sheet as a screen of that sheet: same list, same search. Nothing is
 * preselected, and typing on the closed field opens the list with that text as
 * the search, like the category field.
 */
export function AccountPicker({
  options,
  value,
  onValueChange,
  trigger,
  title,
  searchPlaceholder,
}: {
  options: AccountPickerOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** The field button; receives the trigger props. */
  trigger: ReactElement;
  /** The phone screen's title: the field's label. */
  title: string;
  searchPlaceholder?: string;
}) {
  const { t } = useTranslation();
  const inSheet = useInSheetNavigation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };

  const openFromKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowDown" && !open) {
      e.preventDefault();
      setOpen(true);
    } else if (e.key.length === 1 && e.key !== " ") {
      // Keys that land before the search box takes focus still count.
      e.preventDefault();
      setSearch((prev) => (open ? prev + e.key : e.key));
      setOpen(true);
    }
  };

  const groups = groupOptions(options, (type) => accountTypeLabel(t, type));

  const list = (
    <Command className={inSheet ? "h-auto min-h-0 flex-1 rounded-none bg-transparent" : undefined}>
      <CommandInput
        ref={searchRef}
        value={search}
        onValueChange={setSearch}
        placeholder={searchPlaceholder ?? t("common:search_accounts")}
      />
      <CommandList className={inSheet ? "max-h-none min-h-0 flex-1" : undefined}>
        <CommandEmpty>{t("common:no_results_found", "No results found.")}</CommandEmpty>
        {groups.map((group, index) => (
          <CommandGroup key={index} heading={group.heading}>
            {group.options.map((option) => (
              <CommandItem
                key={option.value}
                {...option.itemProps}
                value={option.value}
                keywords={[option.label]}
                onSelect={() => {
                  onValueChange(option.value);
                  handleOpenChange(false);
                }}
                className="flex items-center gap-2"
              >
                {option.accountType && <AccountTypeIconTile accountType={option.accountType} />}
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {option.currency && (
                  <span className="text-muted-foreground shrink-0 text-xs">{option.currency}</span>
                )}
                {option.value === value && (
                  <Icons.Check
                    data-slot="command-item-check"
                    className="text-muted-foreground h-3.5 w-3.5 shrink-0"
                  />
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );

  if (inSheet) {
    return (
      <>
        <SheetScreenTrigger render={trigger} open={open} onOpenChange={handleOpenChange} />
        {/* The search takes focus on open, so the keyboard comes up with the list. */}
        <SheetScreen
          open={open}
          onOpenChange={handleOpenChange}
          title={title}
          initialFocus={searchRef}
        >
          {list}
        </SheetScreen>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={trigger} onKeyDown={openFromKey} />
      <PopoverContent className="w-(--anchor-width) min-w-60 p-0" align="start">
        {list}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Options under their group, groups in the order their first account comes. An
 * option with neither group nor type (such as "none") leads, without a heading;
 * a single group needs no heading either.
 */
export function groupOptions(
  options: AccountPickerOption[],
  typeLabel: (accountType: string) => string,
) {
  const byHeading = new Map<string, AccountPickerOption[]>();
  for (const option of options) {
    const heading =
      option.group?.trim() || (option.accountType ? typeLabel(option.accountType) : "");
    byHeading.set(heading, [...(byHeading.get(heading) ?? []), option]);
  }
  const headed = [...byHeading].filter(([heading]) => heading !== "").length;
  return [...byHeading]
    .sort(([a], [b]) => Number(a !== "") - Number(b !== ""))
    .map(([heading, grouped]) => ({
      heading: heading && headed > 1 ? heading : undefined,
      options: grouped,
    }));
}
