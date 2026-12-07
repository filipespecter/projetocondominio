// Idade e maioridade a partir da data de nascimento (AAAA-MM-DD ou ISO).
// O cálculo usa só a data (sem fuso), para não mudar a idade perto da meia-noite.

export const LIMITE_MORADORES_POR_APARTAMENTO = 12;

export function dataISO(valor) {
  if (!valor) return "";
  const texto = String(valor);
  return /^\d{4}-\d{2}-\d{2}/.test(texto) ? texto.slice(0, 10) : "";
}

export function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function calcularIdade(nascimento, hoje = hojeISO()) {
  const n = dataISO(nascimento);
  if (!n) return null;
  const [ano, mes, dia] = n.split("-").map(Number);
  const [ha, hm, hd] = hoje.split("-").map(Number);
  let idade = ha - ano;
  if (hm < mes || (hm === mes && hd < dia)) idade -= 1;
  return idade >= 0 ? idade : null;
}

export function situacaoIdade(nascimento, hoje) {
  const idade = calcularIdade(nascimento, hoje);
  if (idade === null) return null;
  return {
    idade,
    menor: idade < 18,
    texto: `${idade} ${idade === 1 ? "ano" : "anos"}`,
    rotulo: idade < 18 ? "Menor de idade" : "Maior de idade",
  };
}

export function dataBR(nascimento) {
  const n = dataISO(nascimento);
  if (!n) return "";
  const [a, m, d] = n.split("-");
  return `${d}/${m}/${a}`;
}
