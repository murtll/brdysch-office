import { clsx } from "clsx";
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { controlClass } from "@/components/Field";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  dotColor?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  id?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  "aria-label"?: string;
}

export function Select<T extends string = string>({
  id,
  value,
  options,
  onChange,
  placeholder = "Select…",
  disabled = false,
  searchable,
  searchPlaceholder = "Search…",
  emptyMessage = "No matching options",
  className,
  "aria-label": ariaLabel,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number }>({
    top: 0,
    left: 0,
    width: 200,
    maxHeight: 240,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isSearchable = searchable ?? options.length > 10;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = Math.min(280, (isSearchable ? 44 : 0) + Math.max(1, filteredOptions.length) * 34 + 10);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openAbove = spaceBelow < Math.min(220, estimatedHeight) && spaceAbove > spaceBelow;
    const availableHeight = openAbove ? spaceAbove : spaceBelow;
    const listMaxHeight = Math.max(120, Math.min(240, availableHeight - (isSearchable ? 50 : 10)));
    const actualHeight = Math.min(estimatedHeight, listMaxHeight + (isSearchable ? 48 : 8));
    const top = openAbove ? Math.max(8, rect.top - actualHeight - 4) : rect.bottom + 4;
    const width = Math.min(window.innerWidth - 16, Math.max(180, rect.width));
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
    setPos({ top, left, width, maxHeight: listMaxHeight });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, filteredOptions.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const idx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(idx >= 0 ? idx : Math.max(0, options.findIndex((o) => !o.disabled)));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (!open) return;
    if (isSearchable) {
      searchInputRef.current?.focus();
    } else {
      listRef.current?.focus();
    }
    const list = listRef.current;
    if (!list) return;
    const selectedEl = list.querySelector<HTMLElement>('[aria-selected="true"]');
    selectedEl?.scrollIntoView({ block: "nearest" });
  }, [open, isSearchable]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onWindowScrollOrResize = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onWindowScrollOrResize);
    window.addEventListener("scroll", onWindowScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onWindowScrollOrResize);
      window.removeEventListener("scroll", onWindowScrollOrResize, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseOption = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const moveActive = (delta: number) => {
    if (filteredOptions.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < filteredOptions.length; i++) {
      next = (next + delta + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[next]?.disabled) break;
    }
    setActiveIndex(next);
    const row = listRef.current?.querySelector<HTMLElement>(`[data-option-index="${next}"]`);
    row?.scrollIntoView({ block: "nearest" });
  };

  const handleNavigationKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveActive(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveActive(-1);
    } else if (e.key === "Home") {
      e.preventDefault();
      const first = filteredOptions.findIndex((o) => !o.disabled);
      if (first >= 0) {
        setActiveIndex(first);
        listRef.current?.querySelector<HTMLElement>(`[data-option-index="${first}"]`)?.scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "End") {
      e.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i--) {
        if (!filteredOptions[i]?.disabled) {
          setActiveIndex(i);
          listRef.current?.querySelector<HTMLElement>(`[data-option-index="${i}"]`)?.scrollIntoView({ block: "nearest" });
          break;
        }
      }
    } else if (e.key === "Enter") {
      const target = filteredOptions[activeIndex];
      if (target && !target.disabled) {
        e.preventDefault();
        chooseOption(target);
      }
    }
  };

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={clsx(
          controlClass,
          "flex cursor-pointer items-center justify-between gap-2 text-left",
          open && "border-accent ring-2 ring-accent/20",
          className,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption?.dotColor ? (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-pill"
              style={{ backgroundColor: selectedOption.dotColor }}
            />
          ) : null}
          <span className={clsx("truncate", !selectedOption && "text-ink-faint")}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={14}
          className={clsx("shrink-0 text-ink-muted transition-transform", open && "rotate-180")}
        />
      </button>

      {open
        ? createPortal(
            <div
              ref={popoverRef}
              style={{ top: pos.top, left: pos.left, width: pos.width }}
              className="fixed z-[60] overflow-hidden rounded-md border border-line bg-surface shadow-lg"
            >
              {isSearchable ? (
                <div className="border-b border-line bg-surface-sunken p-1.5">
                  <div className="relative">
                    <Search
                      size={13}
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={query}
                      placeholder={searchPlaceholder}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setActiveIndex(0);
                      }}
                      onKeyDown={handleNavigationKeyDown}
                      className="w-full rounded-sm border border-line bg-surface py-1 pl-7 pr-2 text-[13px] text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              <div
                ref={listRef}
                role="listbox"
                tabIndex={isSearchable ? -1 : 0}
                aria-label={ariaLabel}
                onKeyDown={isSearchable ? undefined : handleNavigationKeyDown}
                style={{ maxHeight: pos.maxHeight }}
                className="overflow-y-auto p-1 focus:outline-none"
              >
                {filteredOptions.length === 0 ? (
                  <div className="px-2.5 py-3 text-center text-[12px] text-ink-muted">{emptyMessage}</div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const selected = opt.value === value;
                    const highlighted = idx === activeIndex;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        data-option-index={idx}
                        aria-selected={selected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => chooseOption(opt)}
                        className={clsx(
                          "flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[13px] transition-colors",
                          opt.disabled
                            ? "cursor-not-allowed text-ink-faint opacity-50"
                            : selected
                              ? "cursor-pointer bg-accent-soft/60 font-semibold text-accent-ink"
                              : highlighted
                                ? "cursor-pointer bg-surface-muted text-ink"
                                : "cursor-pointer text-ink-soft hover:bg-surface-muted hover:text-ink",
                        )}
                      >
                        {opt.dotColor ? (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-pill"
                            style={{ backgroundColor: opt.dotColor }}
                          />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate">
                          <span>{opt.label}</span>
                          {opt.description ? (
                            <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                              {opt.description}
                            </span>
                          ) : null}
                        </span>
                        {selected ? <Check size={14} className="shrink-0 text-accent" /> : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
