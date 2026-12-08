"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * A card's status picker: a button that opens a single-select listbox.
 *
 * Keyboard (WAI-ARIA listbox pattern):
 *   ↑ / ↓        move between statuses (wraps)
 *   Home / End   first / last status
 *   Enter/Space  pick the focused status
 *   Escape       close and return focus to the button
 *   Tab          close (focus moves on normally)
 *
 * Every key pressed inside the list is stopped from bubbling: the dashboard
 * listens on window for arrows/letters to move between cards, and those must
 * not fire while the user is choosing a status.
 *
 * `open` is controlled by the parent so the S shortcut can open the menu on
 * whichever card holds keyboard focus.
 */
export default function StatusMenu({ statuses, currentStatus, open, onOpenChange, onSelect }) {
  const id = useId();
  const listId = `${id}-list`;
  const triggerRef = useRef(null);
  const wrapperRef = useRef(null);
  const optionRefs = useRef([]);

  const selectedIndex = Math.max(
    0,
    statuses.findIndex((s) => s.id === currentStatus?.id)
  );
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  // Set when the menu closes from the keyboard, so focus returns to the
  // trigger — mouse dismissals (click elsewhere) leave focus where it went.
  const returnFocus = useRef(false);

  // Each time it opens, start on the current status by moving DOM focus
  // there; the option's onFocus updates activeIndex.
  useEffect(() => {
    if (!open) return;
    optionRefs.current[selectedIndex]?.focus();
    // selectedIndex is read once per open, deliberately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) return;
    if (returnFocus.current) {
      returnFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  // Click outside closes.
  useEffect(() => {
    if (!open) return;
    function handleMouseDown(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        onOpenChange(false);
      }
    }
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [open, onOpenChange]);

  function moveTo(index) {
    const count = statuses.length;
    if (count === 0) return;
    const next = (index + count) % count;
    setActiveIndex(next);
    optionRefs.current[next]?.focus();
  }

  function choose(index) {
    const status = statuses[index];
    if (!status) return;
    returnFocus.current = true;
    onSelect(status.id);
    onOpenChange(false);
  }

  function handleListKeyDown(e) {
    e.stopPropagation();

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveTo(activeIndex + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveTo(activeIndex - 1);
        break;
      case "Home":
        e.preventDefault();
        moveTo(0);
        break;
      case "End":
        e.preventDefault();
        moveTo(statuses.length - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(activeIndex);
        break;
      case "Escape":
        e.preventDefault();
        returnFocus.current = true;
        onOpenChange(false);
        break;
      case "Tab":
        onOpenChange(false);
        break;
      default:
        break;
    }
  }

  function handleTriggerKeyDown(e) {
    // ArrowDown on the closed button opens the list, as a native select does.
    if (e.key === "ArrowDown" && !open) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(true);
    }
  }

  return (
    <div className="relative" ref={wrapperRef} data-stop-nav>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Status: ${currentStatus?.name || "No status"}. Change status`}
        className="flex min-h-9 items-center gap-2 rounded-md px-2 py-1 text-xs transition hover:bg-card-hover"
      >
        <span
          aria-hidden="true"
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: currentStatus?.color_hex || "#9C9286" }}
        />
        <span className="text-text-muted">{currentStatus?.name || "No status"}</span>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Change status"
          onKeyDown={handleListKeyDown}
          className="absolute left-0 top-full z-10 mt-1 max-h-64 w-44 overflow-y-auto rounded-lg border border-border bg-card py-1 shadow-lg"
        >
          {statuses.map((s, index) => {
            const selected = s.id === currentStatus?.id;
            return (
              <li
                key={s.id}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                role="option"
                aria-selected={selected}
                tabIndex={index === activeIndex ? 0 : -1}
                onClick={() => choose(index)}
                onFocus={() => setActiveIndex(index)}
                // Inset ring: the list scrolls, so an outset one would clip.
                className={`flex min-h-9 w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-xs transition hover:bg-card-hover focus-visible:bg-card-hover focus-visible:outline-offset-[-2px] ${
                  selected ? "font-semibold text-text" : "text-text-muted"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color_hex }}
                />
                {s.name}
                {selected && (
                  <span aria-hidden="true" className="ml-auto text-accent">
                    ✓
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
