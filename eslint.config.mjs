import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  // `next lint` skipped build output on its own; the ESLint CLI lints whatever
  // it is pointed at, so the generated directories are named here instead.
  {
    ignores: [".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // Apostrophes in copy are escaped correctly by React at render time.
      // The brand voice uses contractions throughout; encoding them as &apos;
      // would clutter the source without changing the rendered output.
      "react/no-unescaped-entities": "off",
    },
  },
];

export default eslintConfig;
