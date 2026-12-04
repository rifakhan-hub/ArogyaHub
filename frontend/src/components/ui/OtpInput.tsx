import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { fieldClass } from "./Input";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  length?: number;
  invalid?: boolean;
  disabled?: boolean;
  focusFirst?: boolean;
}

export function OtpInput({
  value,
  onChange,
  label,
  length = 6,
  invalid,
  disabled,
  focusFirst,
}: OtpInputProps) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const touched = useRef(false);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (focusFirst) boxes.current[0]?.focus();
  }, [focusFirst]);

  useEffect(() => {
    if (!value && !disabled && touched.current) boxes.current[0]?.focus();
  }, [value, disabled]);

  function focus(index: number) {
    boxes.current[Math.max(0, Math.min(length - 1, index))]?.focus();
  }

  function put(index: number, typed: string) {
    const clean = typed.replace(/\D/g, "");
    if (!clean) return;
    const start = Math.min(index, value.length);
    const next = (value.slice(0, start) + clean + value.slice(start + clean.length)).slice(
      0,
      length,
    );
    touched.current = true;
    onChange(next);
    focus(start + clean.length);
  }

  function handleChange(index: number, typed: string) {
    const clean = typed.replace(/\D/g, "");
    const old = digits[index];
    put(index, old && clean.length === 2 ? clean.replace(old, "") || old : clean);
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      const target = digits[index] ? index : index - 1;
      if (target < 0) return;
      onChange(value.slice(0, target) + value.slice(target + 1));
      focus(target);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focus(index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focus(Math.min(index + 1, value.length));
    }
  }

  return (
    <div
      role="group"
      aria-label={label}
      className="grid w-full max-w-xs grid-cols-6 gap-2 sm:max-w-sm sm:gap-2.5"
    >
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          aria-label={`${label}, digit ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          disabled={disabled}
          value={digit}
          onFocus={(e) => e.target.select()}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => {
            e.preventDefault();
            put(i, e.clipboardData.getData("text"));
          }}
          className={cn(
            fieldClass,
            "text-h3 aspect-square h-auto w-full p-0 text-center font-semibold tabular-nums",
            digit && "border-primary/60 bg-primary-soft/40",
          )}
        />
      ))}
    </div>
  );
}
