/**
 * MIGRAÇÃO DOS USUÁRIOS PARA O PADRÃO NOVO
 * primeiro nome + outro nome (2º nome) + sigla do condomínio + número, até 15 caracteres, único no sistema.
 *
 *   node src/scripts/migrarUsuarios.js            → PRÉVIA: só lista "antes → depois", não grava nada
 *   node src/scripts/migrarUsuarios.js --aplicar  → grava tudo numa única transação
 *
 * Só altera usuários de condomínio ativos (síndico, gestores, porteiros e moradores).
 * Equipe da Central e usuários excluídos não mudam. Senhas, permissões e histórico não mudam.
 * Também grava a sigla usada em settings.usernameSigla de cada condomínio.
 */
import prisma from "../config/prisma.js";
import { montarUsuario, opcoesDoNome, siglaDoCondominio } from "../services/UsernameService.js";

const aplicar = process.argv.includes("--aplicar");
const PERFIL = { CONDOMINIUM_ADMIN: "Síndico", MANAGER: "Gestor", DOORMAN: "Porteiro", RESIDENT: "Morador" };

async function main() {
  const condominios = await prisma.condominium.findMany({ where: { deletedAt: null }, select: { id: true, name: true, settings: true }, orderBy: { createdAt: "asc" } });
  const todos = await prisma.user.findMany({ select: { id: true, username: true } });
  const ocupados = new Set(todos.map((u) => String(u.username).toLowerCase()));
  const plano = [];
  const siglas = [];

  for (const c of condominios) {
    const sigla = siglaDoCondominio(c);
    if (c.settings?.usernameSigla !== sigla) siglas.push({ id: c.id, settings: { ...(c.settings && typeof c.settings === "object" ? c.settings : {}), usernameSigla: sigla } });
    const usuarios = await prisma.user.findMany({
      where: { condominiumId: c.id, deletedAt: null, role: { in: Object.keys(PERFIL) } },
      select: { id: true, name: true, username: true, role: true },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });
    for (const u of usuarios) {
      const atual = String(u.username).toLowerCase();
      ocupados.delete(atual);
      const { primeiro, outro } = opcoesDoNome(u.name);
      let novo = atual;
      if (primeiro) {
        for (let n = 1; n <= 999; n += 1) {
          const candidato = montarUsuario({ primeiro, outro, sigla, numero: n });
          if (!ocupados.has(candidato)) { novo = candidato; break; }
        }
      }
      ocupados.add(novo);
      plano.push({ condominio: c.name, perfil: PERFIL[u.role], nome: u.name, antes: u.username, depois: novo, id: u.id });
    }
  }

  console.log(aplicar ? "APLICANDO MIGRAÇÃO" : "PRÉVIA (nada foi gravado). Para gravar: --aplicar");
  console.table(plano.map(({ id, ...linha }) => linha));
  const mudancas = plano.filter((p) => p.antes !== p.depois);
  console.log(`${plano.length} usuário(s); ${mudancas.length} mudam; ${siglas.length} condomínio(s) recebem a sigla.`);

  if (aplicar && (mudancas.length || siglas.length)) {
    await prisma.$transaction(async (tx) => {
      // 1º passo: nomes temporários, para trocas em cadeia não baterem na restrição única.
      for (const m of mudancas) await tx.user.update({ where: { id: m.id }, data: { username: `~mig-${m.id.slice(0, 18)}` } });
      for (const m of mudancas) await tx.user.update({ where: { id: m.id }, data: { username: m.depois } });
      for (const s of siglas) await tx.condominium.update({ where: { id: s.id }, data: { settings: s.settings } });
    }, { timeout: 120000 });
    console.log("Migração aplicada.");
  }
}

main()
  .catch((e) => { console.error("Falha na migração:", e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
