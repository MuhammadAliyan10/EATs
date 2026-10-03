import { z } from "zod";

export const loginEmailSchema = z.string()
  .trim()
  .min(1, "Email is required.")
  .max(254, "Email must be 254 characters or fewer.")
  .email("Enter a valid email address.")
  .transform((email) => email.toLowerCase());

export const loginSchema = z.object({
  email: loginEmailSchema,
  password: z.string()
    .min(6, "Password must be at least 6 characters.")
    .max(256, "Password must be 256 characters or fewer."),
});

export type LoginInput = z.infer<typeof loginSchema>;
