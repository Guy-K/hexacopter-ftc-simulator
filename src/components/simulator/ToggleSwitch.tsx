interface ToggleSwitchProps {
  label: string;
  /** Leave the label out of sight when a heading beside the switch already says it. */
  hideLabel?: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** Shows what is on now. A press changes it. */
export function ToggleSwitch({ label, hideLabel = false, checked, onChange }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="group flex min-h-11 min-w-11 shrink-0 items-center gap-2 text-xs short:min-h-9"
    >
      {!hideLabel && <span>{label}</span>}
      <span
        aria-hidden="true"
        className="flex h-6 w-11 items-center rounded-full border border-[#6f86b0] bg-[#1a2a48] p-0.5 transition-colors group-aria-checked:border-[#3ee0c5] group-aria-checked:bg-[#3ee0c5]"
      >
        <span className="size-[18px] rounded-full bg-[#d5e4ff] transition-transform group-aria-checked:translate-x-5 group-aria-checked:bg-[#06211c]" />
      </span>
      <span aria-hidden="true" className="w-5 text-left font-semibold">
        {checked ? "On" : "Off"}
      </span>
    </button>
  );
}
