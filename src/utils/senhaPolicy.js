/**
 * Regra única de senha (igual à do backend em backend/src/utils/PasswordPolicy.js):
 * mínimo de 8 caracteres, máximo de 128 e pelo menos 1 caractere especial.
 */
export const SENHA_MIN = 8;
export const SENHA_MAX = 128;
export const SENHA_REGRA_TEXTO = "Mínimo de 8 caracteres, com pelo menos 1 caractere especial (ex.: ! @ # $ % & *).";

const ESPECIAL = /[^\p{L}\p{N}\s]/u;

export function temCaractereEspecial(senha) {
  return ESPECIAL.test(String(senha ?? ""));
}

/** Retorna a mensagem de erro da senha ou null quando ela está válida. */
export function erroSenha(valor, rotulo = "senha") {
  const senha = String(valor ?? "");
  if (!senha) return `Informe a ${rotulo}.`;
  if (senha.length < SENHA_MIN) return `A ${rotulo} deve possuir pelo menos ${SENHA_MIN} caracteres.`;
  if (senha.length > SENHA_MAX) return `A ${rotulo} deve possuir no máximo ${SENHA_MAX} caracteres.`;
  if (!temCaractereEspecial(senha)) return `A ${rotulo} deve possuir pelo menos 1 caractere especial (ex.: ! @ # $ % & *).`;
  return null;
}

/** Gera uma senha temporária forte que já cumpre a regra. */
export function gerarSenhaTemporaria(tamanho = 14) {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const numeros = "23456789";
  const especiais = "!@#$%&*?";
  const todos = letras + numeros + especiais;
  const aleatorio = (max) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  };
  const partes = [especiais[aleatorio(especiais.length)], numeros[aleatorio(numeros.length)], letras[aleatorio(letras.length)]];
  while (partes.length < tamanho) partes.push(todos[aleatorio(todos.length)]);
  for (let i = partes.length - 1; i > 0; i -= 1) {
    const j = aleatorio(i + 1);
    [partes[i], partes[j]] = [partes[j], partes[i]];
  }
  return partes.join("");
}
