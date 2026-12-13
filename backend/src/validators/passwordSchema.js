import { z } from "zod";
import { passwordPolicyError } from "../utils/PasswordPolicy.js";

/** Campo de senha no Zod usando a regra única (8+ caracteres e 1 especial). */
export function passwordField(label = "senha") {
  return z.string({ error: `A ${label} é obrigatória.` }).superRefine((value, ctx) => {
    const message = passwordPolicyError(value, label);
    if (message) ctx.addIssue({ code: "custom", message });
  });
}
