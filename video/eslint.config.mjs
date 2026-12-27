import { config } from "@remotion/eslint-config-flat";

export default [
  ...config,
  // Stand-ins match the real signatures; parameters they ignore are named with a leading _.
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];
