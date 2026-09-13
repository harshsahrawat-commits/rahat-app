import { forwardRef, type InputHTMLAttributes } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
};

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid = false, className = "", ...rest },
  ref,
) {
  const borderColor = invalid ? "border-primary" : "border-border";

  return (
    <input
      ref={ref}
      className={`w-full bg-surface text-text placeholder:text-muted border ${borderColor} rounded-md px-4 py-3 text-[16px] min-h-[44px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 transition-colors ${className}`}
      {...rest}
    />
  );
});

export default Input;
