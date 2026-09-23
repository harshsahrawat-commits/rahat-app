import { forwardRef, type InputHTMLAttributes } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
};

/**
 * A text field, with an edge you can see on the brand's pink (issue #120): the
 * darker border (muted at 75%, about 3:1 against the page and a card) and the
 * page colour as its fill, so a field inside a card is not card-on-card. The
 * everyday border colour is 1.3:1, below the 3:1 a control's edge needs. The
 * School set-up fields (app/[school]/admin/ui/fields.tsx) use the same pair.
 */
const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid = false, className = "", ...rest },
  ref,
) {
  const borderColor = invalid ? "border-primary" : "border-muted/75";

  return (
    <input
      ref={ref}
      className={`w-full bg-bg text-text placeholder:text-muted border ${borderColor} rounded-md px-4 py-3 text-[16px] min-h-[44px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 transition-colors ${className}`}
      {...rest}
    />
  );
});

export default Input;
