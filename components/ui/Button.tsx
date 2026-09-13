import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  fullWidth?: boolean;
  size?: "default" | "large";
};

export default function Button({
  children,
  fullWidth = false,
  size = "default",
  className = "",
  ...rest
}: ButtonProps) {
  const sizing =
    size === "large"
      ? "px-6 py-4 text-[17px]"
      : "px-5 py-3 text-[15px]";

  const width = fullWidth ? "w-full" : "";

  return (
    <button
      className={`inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-[background-color,opacity] duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[44px] ${sizing} ${width} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
