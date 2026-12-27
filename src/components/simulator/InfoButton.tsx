import { useEffect, useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

interface InfoButtonProps {
  /** What the text explains. Screen readers hear "About …". */
  topic: string;
  children: ReactNode;
  className?: string;
  /** Where the text opens, so that it does not cover what it explains. */
  side?: "top" | "bottom";
}

/** Long enough to move the mouse from the button to the text without losing it. */
const HOVER_GRACE_MS = 150;

/** An (i) that opens on tap, click or keyboard, and also on hover with a mouse. */
export function InfoButton({ topic, children, className = "", side = "bottom" }: InfoButtonProps) {
  // A click keeps the text open. Hovering shows it only while the mouse is there.
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(leaving.current), []);

  const enter = () => {
    clearTimeout(leaving.current);
    setHovered(true);
  };
  const leave = () => {
    clearTimeout(leaving.current);
    leaving.current = setTimeout(() => setHovered(false), HOVER_GRACE_MS);
  };

  return (
    <Popover
      open={pinned || hovered}
      onOpenChange={(open) => {
        setPinned(open);
        if (!open) setHovered(false);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`About ${topic}`}
          onClick={(event) => {
            // Hovering has already opened it, so this click keeps it open instead of closing it.
            if (hovered && !pinned) {
              event.preventDefault();
              setPinned(true);
            }
          }}
          onPointerEnter={(event) => event.pointerType === "mouse" && enter()}
          onPointerLeave={leave}
          className={`group grid size-11 shrink-0 place-items-center rounded-full ${className}`}
        >
          <span
            aria-hidden="true"
            className="grid size-5 place-items-center rounded-full border border-[#8aa0c8] font-serif text-xs italic text-[#d5e4ff] group-hover:border-[#3ee0c5] group-hover:text-[#3ee0c5] group-data-[state=open]:border-[#3ee0c5] group-data-[state=open]:bg-[#3ee0c5] group-data-[state=open]:text-[#06211c]"
          >
            i
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        collisionPadding={12}
        aria-label={`About ${topic}`}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onPointerEnter={(event) => event.pointerType === "mouse" && enter()}
        onPointerLeave={leave}
        className="w-80 max-w-[calc(100vw-24px)] space-y-2 rounded-xl border-[#35507f] bg-[#13203a] text-sm leading-6 text-[#d5e4ff] shadow-2xl shadow-black/60"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
