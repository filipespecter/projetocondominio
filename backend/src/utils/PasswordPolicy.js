import { ApiError } from "./ApiError.js";

/**
 * Regra única de senha do InfinityCondo (todos os perfis e a Central):
 * - mínimo de 8 e máximo de 128 caracteres;
 * - pelo menos 1 caractere especial (ex.: ! @ # $ % & * . - _ ?);
 * - não pode ser uma senha comum nem um caractere repetido.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_RULE_TEXT = "mínimo de 8 caracteres, com pelo menos 1 caractere especial (ex.: ! @ # $ % & *)";

const SPECIAL = /[^\p{L}\p{N}\s]/u;
const COMMON = new Set([
  "123456789012","password1234","senha123456","qwerty123456","admin123456","infinitycondo","starinfinity","111111111111",
  "senha@123","senha@1234","senha#123","admin@123","admin@1234","mudar@123","teste@123","12345678!","123456@!","abc@1234","qwerty@123","password@1",
]);

export function passwordPolicyError(value, label = "senha") {
  const password = String(value ?? "");
  if (!password) return `A ${label} é obrigatória.`;
  if (password.length < PASSWORD_MIN_LENGTH) return `A ${label} deve possuir pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  if (password.length > PASSWORD_MAX_LENGTH) return `A ${label} deve possuir no máximo ${PASSWORD_MAX_LENGTH} caracteres.`;
  if (!SPECIAL.test(password)) return `A ${label} deve possuir pelo menos 1 caractere especial (ex.: ! @ # $ % & *).`;
  if (COMMON.has(password.toLowerCase()) || /^(.)\1+$/.test(password)) return `A ${label} é muito comum. Escolha uma senha exclusiva.`;
  return null;
}

export function validatePasswordPolicy(value, label = "senha") {
  const message = passwordPolicyError(value, label);
  if (message) throw new ApiError(message, 400);
  return String(value);
}
