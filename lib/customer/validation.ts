import { z } from "zod";
import { canonicalPakistaniPhone } from "@/lib/phone";

const phoneInput = z.string().trim().min(1, "Enter your mobile number.").max(24, "Enter a valid Pakistani mobile number.")
  .transform((value, context) => {
    const phone = canonicalPakistaniPhone(value);
    if (!phone) context.addIssue({ code: "custom", message: "Enter a valid Pakistani mobile number, such as 03026767428." });
    return phone ?? "";
  }).pipe(z.string().regex(/^03\d{9}$/, "Enter a valid Pakistani mobile number, such as 03026767428."));

const fullName = z.string().trim().min(2, "Enter your name.").max(120, "Name must be 120 characters or fewer.")
  .refine((value) => /\p{L}/u.test(value), "Enter a name with at least one letter.")
  .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value), "Name contains unsupported characters.");

export const customerPhoneSchema = phoneInput;
export const customerSignupSchema = z.object({
  fullName,
  phone: phoneInput,
}).strict();
export const customerSignupPasswordSchema = z.object({
  password: z.string().min(10, "Use at least 10 characters.").max(128, "Password must be 128 characters or fewer."),
}).strict();
export const customerSignupPasswordFormSchema = customerSignupPasswordSchema.extend({
  confirmPassword: z.string().min(1, "Retype your password to confirm it."),
}).strict().refine((value) => value.password === value.confirmPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match.",
});
export const customerLoginSchema = z.object({
  phone: phoneInput,
  password: z.string().min(1, "Enter your password.").max(128, "Password must be 128 characters or fewer."),
}).strict();
export const customerOtpSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code.");
export const customerSignupVerificationSchema = customerSignupSchema.extend({ code: customerOtpSchema }).strict();
export const customerPasswordResetSchema = z.object({
  phone: phoneInput,
  code: customerOtpSchema,
  newPassword: z.string().min(10, "Use at least 10 characters.").max(128, "Password must be 128 characters or fewer."),
}).strict();

export type CustomerSignupInput = z.infer<typeof customerSignupSchema>;
export type CustomerSignupPasswordInput = z.infer<typeof customerSignupPasswordFormSchema>;
export type CustomerLoginInput = z.infer<typeof customerLoginSchema>;
