import { useEffect, useMemo, useState } from "react";
import apartmentApi from "../../Services/apartmentApi.js";
import residentApi from "../../Services/residentApi.js";
import providerAccessApi from "../../Services/providerAccessApi.js";
import "../../styles/acervo.css";
import authApi from "../../Services/authApi.js";
import documentApi from "../../Services/documentApi.js";
import { downloadDataUrl, fileToDataUrl } from "../../utils/fileData.js";
import CampoArquivo from "../../components/CampoArquivo.jsx";
import { confirmDialog } from "../../components/GlobalDialogs.jsx";
import { visualizarArquivo } from "../../components/FileViewer.jsx";
import "../../styles/infinityModules.css";

const categories = [
  ["CONVENCAO", "Convenção"],
  ["REGIMENTO_INTERNO", "Regimento interno"],
  ["ATA", "Ata"],
  ["CIRCULAR", "Circular"],
  ["CONTRATO", "Contrato"],
  ["PRESTACAO_CONTAS", "Prestação de contas"],
  ["COMUNICADO", "Comunicado"],
  ["OUTROS", "Outros"],
];
const visibilities = [
  ["MANAGERS_ONLY", "Somente gestão"],
  ["RESIDENTS", "Moradores"],
  ["DOORMEN", "Porteiros"],
  ["ALL", "Moradores e porteiros"],
];
const initialForm = {
  title: "",
  description: "",
  category: "COMUNICADO",
  visibility: "RESIDENTS",
  documentDate: "",
  apartmentId: "",
  residentId: "",
  providerAccessId: "",
  files: [],
};
// 28/12/2026: rótulo do serviço de prestador (prestador · serviço · data).
const serviceName = (a) => {
  const data = a.scheduledDate ? String(a.scheduledDate).slice(0, 10).split("-").reverse().join("/") : "";
  return [a.serviceProvider?.name, a.serviceDescription, data].filter(Boolean).join(" · ") || "Serviço";
};
const labelOf = (items, value) =>
  items.find(([key]) => key === value)?.[1] ?? value;
const bytes = (value) => {
  const n = Number(value) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};
const ext = (name) =>
  String(name || "")
    .split(".")
    .pop()
    .toLowerCase();
const dateKey = (d) => String(d.documentDate || d.createdAt || "").slice(0, 10);
const unitName = (a) => [a.block, a.number].filter(Boolean).join(" · ");
const personName = (r) => r.user?.name || r.name || "Morador";
const blank = {
  unit: "",
  resident: "",
  format: "",
  year: "",
  month: "",
  order: "new",
};

export default function DocumentosCondominio() {
  const [user, setUser] = useState(null),
    [items, setItems] = useState([]),
    [form, setForm] = useState(initialForm),
    [editingId, setEditingId] = useState(null),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [feedback, setFeedback] = useState(null),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false);
  const manager = ["CONDOMINIUM_ADMIN", "MANAGER"].includes(user?.role);
  async function load() {
    setLoading(true);
    try {
      const [currentUser, documents] = await Promise.all([
        authApi.me(),
        documentApi.list(),
      ]);
      setUser(currentUser);
      setItems(documents ?? []);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error?.message ?? "Não foi possível carregar os documentos.",
      });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  const [showForm, setShowForm] = useState(false),
    [advanced, setAdvanced] = useState(false);
  const [units, setUnits] = useState([]),
    [people, setPeople] = useState([]),
    [services, setServices] = useState([]),
    [filters, setFilters] = useState(blank),
    [page, setPage] = useState(1),
    [limit, setLimit] = useState(10);
  useEffect(() => {
    if (!manager) return;
    Promise.all([apartmentApi.list(), residentApi.list()])
      .then(([u, p]) => {
        setUnits(u.items ?? u);
        setPeople(p.items ?? p);
      })
      .then(() => providerAccessApi.list())
      .then((lista) => setServices((lista?.items ?? lista ?? []).filter((a) => a.status !== "CANCELED")))
      .catch(() =>
        setFeedback({
          type: "error",
          text: "Não foi possível consultar os vínculos.",
        }),
      );
  }, [manager]);
  const filter = (key, value) => {
    setFilters({ ...filters, [key]: value });
    setPage(1);
  };
  const link = (key, value) =>
    setForm({
      ...form,
      [key]: value,
      ...(key === "apartmentId" ? { residentId: "" } : {}),
      visibility: "MANAGERS_ONLY",
    });
  const linked = !!(form.apartmentId || form.residentId);
  const filtered = useMemo(
    () =>
      items
        .filter((i) => {
          const d = dateKey(i);
          return (
            (!filters.start || d >= filters.start) &&
            (!filters.end || d <= filters.end) &&
            (!category || i.category === category) &&
            (!filters.year || d.slice(0, 4) === filters.year) &&
            (!filters.month || d.slice(5, 7) === filters.month) &&
            (!filters.format || ext(i.fileName) === filters.format) &&
            (!filters.unit || i.apartmentId === filters.unit) &&
            (!filters.resident || i.residentId === filters.resident) &&
            [
              i.title,
              i.fileName,
              i.description,
              labelOf(categories, i.category),
            ]
              .join(" ")
              .toLowerCase()
              .includes(search.trim().toLowerCase())
          );
        })
        .sort((a, b) =>
          filters.order === "name"
            ? a.title.localeCompare(b.title, "pt-BR", { numeric: true })
            : dateKey(a).localeCompare(dateKey(b)) *
              (filters.order === "new" ? -1 : 1),
        ),
    [items, filters, category, search],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / limit)),
    current = Math.min(page, pages);
  const options = (rows, key) =>
    rows.map((x) => (
      <option key={x.id} value={x.id}>
        {key(x)}
      </option>
    ));
  const metrics = useMemo(
    () => ({
      residents: items.filter((x) =>
        ["RESIDENTS", "ALL"].includes(x.visibility),
      ).length,
      doormen: items.filter((x) => ["DOORMEN", "ALL"].includes(x.visibility))
        .length,
      management: items.filter((x) => x.visibility === "MANAGERS_ONLY").length,
      size: items.reduce((sum, x) => sum + (Number(x.fileSize) || 0), 0),
    }),
    [items],
  );
  function edit(item) {
    setShowForm(true);
    setEditingId(item.id);
    setForm({
      title: item.title ?? "",
      description: item.description ?? "",
      category: item.category ?? "COMUNICADO",
      visibility: item.visibility ?? "MANAGERS_ONLY",
      documentDate: item.documentDate
        ? String(item.documentDate).slice(0, 10)
        : "",
      apartmentId: item.apartmentId || "",
      residentId: item.residentId || "",
      providerAccessId: item.providerAccessId || "",
      files: [],
    });
    setFeedback(null);
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  }
  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(initialForm);
  }
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const files = form.files;
    if (
      (!editingId && !files.length) ||
      files.length > 10 ||
      new Set(files.map((f) => ext(f.name))).size > 1
    )
      return setFeedback({
        type: "error",
        text: "Escolha de 1 a 10 arquivos da mesma extensão.",
      });
    setSaving(true);
    let done = 0;
    try {
      for (const file of files.length ? files : [null]) {
        const title =
          files.length > 1 || form.batch
            ? [form.title.trim(), file.name]
                .filter(Boolean)
                .join(" · ")
                .slice(0, 180)
            : form.title.trim() || file?.name;
        const payload = {
          title,
          description: form.description || null,
          category: form.category,
          visibility: form.visibility,
          documentDate: form.documentDate || null,
          apartmentId: form.apartmentId || null,
          residentId: form.residentId || null,
          ...(manager ? { providerAccessId: form.providerAccessId || null } : {}),
        };
        if (file) {
          setFeedback({
            type: "ok",
            text: "Enviando " + (done + 1) + " de " + files.length,
          });
          payload.fileName = file.name;
          payload.fileDataUrl = await fileToDataUrl(file);
        }
        if (editingId) await documentApi.update(editingId, payload);
        else await documentApi.create(payload);
        done++;
      }
      setFeedback({
        type: "ok",
        text: editingId
          ? "Documento atualizado."
          : done + " documento(s) adicionado(s).",
      });
      resetForm();
      setPage(1);
    } catch (error) {
      setForm({
        ...form,
        files: files.slice(done),
        batch: form.batch || files.length > 1,
      });
      setFeedback({
        type: "error",
        text:
          done +
          " concluído(s). " +
          (error.message || "Falha no envio.") +
          " Confira o acervo antes de reenviar.",
      });
    } finally {
      await load();
      setSaving(false);
    }
  }
  async function download(item) {
    setFeedback(null);
    try {
      const file = await documentApi.download(item.id);
      downloadDataUrl(file.dataUrl, file.fileName || item.fileName);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error?.message ?? "Não foi possível baixar o documento.",
      });
    }
  }
  async function preview(item) {
    setFeedback(null);
    try {
      const file = await documentApi.download(item.id);
      if (!file?.dataUrl) throw new Error("Arquivo indisponível.");
      visualizarArquivo(file.dataUrl, file.fileName || item.fileName);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error?.message ?? "Não foi possível visualizar o documento.",
      });
    }
  }
  async function remove(id, nome) {
    if (
      !(await confirmDialog(
        `Remover ${nome ? `"${nome}"` : "este documento"}? O documento deixa de aparecer para todos os perfis.`,
        {
          title: "Remover documento",
          danger: true,
          confirmText: "Remover",
          cancelText: "Cancelar",
        },
      ))
    )
      return;
    setFeedback(null);
    try {
      await documentApi.remove(id);
      if (editingId === id) resetForm();
      setFeedback({ type: "ok", text: "Documento removido." });
      await load();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error?.message ?? "Não foi possível remover o documento.",
      });
    }
  }
  return (
    <div className="icm-page acervo-page">
      <section className="icm-hero">
        <div>
          <span className="icm-kicker">📚 Gestão documental</span>
          <h1>Central de Documentos</h1>
          <p>
            Organize convenção, regimento, atas, circulares, prestação de contas
            e demais arquivos do condomínio com acesso controlado por perfil.
          </p>
        </div>
        <div className="icm-hero-count">
          <strong>{items.length}</strong>
          <span>no acervo</span>
        </div>
      </section>
      <section className="icm-metrics">
        <div className="icm-metric">
          <span>Visíveis a moradores</span>
          <strong>{metrics.residents}</strong>
        </div>
        <div className="icm-metric">
          <span>Visíveis à portaria</span>
          <strong>{metrics.doormen}</strong>
        </div>
        <div className="icm-metric">
          <span>Somente gestão</span>
          <strong>{metrics.management}</strong>
        </div>
        <div className="icm-metric">
          <span>Armazenamento do acervo</span>
          <strong style={{ fontSize: 20 }}>{bytes(metrics.size)}</strong>
        </div>
      </section>
      {feedback && (
        <div className={`icm-message icm-message-${feedback.type}`}>
          {feedback.text}
        </div>
      )}
      {manager && (
        <div className="acervo-open">
          <button
            className="icm-btn icm-btn-primary"
            disabled={saving}
            onClick={() => (showForm ? resetForm() : setShowForm(true))}
          >
            {showForm ? "Fechar formulário" : "+ Adicionar documentos"}
          </button>
        </div>
      )}
      {manager && showForm && (
        <form className="icm-card icm-form" onSubmit={save}>
          <fieldset disabled={saving} className="acervo-form">
            <h2>{editingId ? "Editar documento" : "Adicionar ao acervo"}</h2>
            <div className="icm-form-grid">
              <F label={editingId ? "Título *" : "Título ou prefixo do lote"}>
                <input
                  className="icm-input"
                  required={!!editingId}
                  placeholder="Usar nome do arquivo"
                  minLength={2}
                  maxLength={180}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </F>
              <F label="Categoria *">
                <select
                  className="icm-select"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                >
                  {categories.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </F>
              <F label="Quem pode visualizar *">
                <select
                  className="icm-select"
                  disabled={linked}
                  value={form.visibility}
                  onChange={(e) =>
                    setForm({ ...form, visibility: e.target.value })
                  }
                >
                  {visibilities.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </F>
              <F label="Data do documento">
                <input
                  className="icm-input"
                  type="date"
                  value={form.documentDate}
                  onChange={(e) =>
                    setForm({ ...form, documentDate: e.target.value })
                  }
                />
              </F>
              <F label="Unidade (opcional)">
                <select
                  className="icm-select"
                  value={form.apartmentId}
                  onChange={(e) => link("apartmentId", e.target.value)}
                >
                  <option value="">Sem unidade</option>
                  {form.apartmentId && !units.some((u) => u.id === form.apartmentId) && (
                    <option value={form.apartmentId}>Unidade arquivada (vínculo anterior)</option>
                  )}
                  {options(units, unitName)}
                </select>
              </F>
              <F label="Morador (opcional)">
                <select
                  className="icm-select"
                  value={form.residentId}
                  onChange={(e) => link("residentId", e.target.value)}
                >
                  <option value="">Sem morador</option>
                  {form.residentId &&
                    !people.some(
                      (r) =>
                        r.id === form.residentId &&
                        (!form.apartmentId || (r.apartmentId ?? r.apartment?.id) === form.apartmentId),
                    ) && <option value={form.residentId}>Morador arquivado ou de outra unidade (vínculo anterior)</option>}
                  {options(
                    people.filter(
                      (r) =>
                        !form.apartmentId ||
                        (r.apartmentId ?? r.apartment?.id) === form.apartmentId,
                    ),
                    personName,
                  )}
                </select>
              </F>
              <F label="Serviço de prestador (opcional)">
                <select
                  className="icm-select"
                  value={form.providerAccessId}
                  onChange={(e) => setForm({ ...form, providerAccessId: e.target.value })}
                >
                  <option value="">Sem serviço</option>
                  {form.providerAccessId && !services.some((a) => a.id === form.providerAccessId) && (
                    <option value={form.providerAccessId}>Serviço arquivado (vínculo anterior)</option>
                  )}
                  {services.map((a) => (
                    <option key={a.id} value={a.id}>{serviceName(a)}</option>
                  ))}
                </select>
              </F>
              {linked && (
                <small style={{ gridColumn: "1 / -1" }}>
                  Vínculos valem para todo o lote. Acesso restrito à gestão.
                </small>
              )}
              <F label="Descrição" full>
                <textarea
                  className="icm-textarea"
                  placeholder="Descreva o conteúdo ou a finalidade deste documento."
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                />
              </F>
              <F
                label={
                  editingId
                    ? "Substituir arquivo (opcional)"
                    : "Até 10 arquivos da mesma extensão"
                }
                full
              >
                <CampoArquivo
                  arquivos={form.files}
                  multiplo={!editingId}
                  maximo={editingId ? 1 : 10}
                  mesmaExtensao
                  desabilitado={saving}
                  onChange={(files) => setForm({ ...form, files })}
                />
              </F>
            </div>
            <div className="icm-actions">
              <button className="icm-btn icm-btn-primary" disabled={saving}>
                {saving
                  ? "Salvando..."
                  : editingId
                    ? "Salvar alterações"
                    : "Adicionar documento"}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="icm-btn icm-btn-neutral"
                  onClick={resetForm}
                >
                  Cancelar edição
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
      <section className="icm-card acervo">
        <div className="acervo-filtros">
          <input
            type="search"
            aria-label="Pesquisar documentos"
            placeholder="Buscar título ou arquivo"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Categoria"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas as categorias</option>
            {categories.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Ordenar acervo"
            value={filters.order}
            onChange={(e) => filter("order", e.target.value)}
          >
            <option value="new">Mais recentes</option>
            <option value="old">Mais antigos</option>
            <option value="name">Título A–Z</option>
          </select>
          <button
            aria-expanded={advanced}
            onClick={() => setAdvanced(!advanced)}
          >
            {advanced ? "Ocultar filtros" : "Mais filtros"}
          </button>
        </div>
        {advanced && (
          <div className="acervo-filtros extras">
            <select
              aria-label="Ano"
              value={filters.year}
              onChange={(e) => filter("year", e.target.value)}
            >
              <option value="">Todos os anos</option>
              {[...new Set(items.map((i) => dateKey(i).slice(0, 4)))]
                .sort()
                .reverse()
                .map((y) => (
                  <option key={y}>{y}</option>
                ))}
            </select>
            <select
              aria-label="Mês"
              value={filters.month}
              onChange={(e) => filter("month", e.target.value)}
            >
              <option value="">Todos os meses</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={String(i + 1).padStart(2, "0")}>
                  {new Date(2026, i, 1).toLocaleString("pt-BR", {
                    month: "long",
                  })}
                </option>
              ))}
            </select>
            {manager && (
              <>
                <select
                  aria-label="Filtrar unidade"
                  value={filters.unit}
                  onChange={(e) => filter("unit", e.target.value)}
                >
                  <option value="">Todas as unidades</option>
                  {options(units, unitName)}
                </select>
                <select
                  aria-label="Filtrar morador"
                  value={filters.resident}
                  onChange={(e) => filter("resident", e.target.value)}
                >
                  <option value="">Todos os moradores</option>
                  {options(people, personName)}
                </select>
              </>
            )}
            <select
              aria-label="Formato"
              value={filters.format}
              onChange={(e) => filter("format", e.target.value)}
            >
              <option value="">Todos os formatos</option>
              {[...new Set(items.map((i) => ext(i.fileName)))]
                .sort()
                .map((x) => (
                  <option key={x} value={x}>
                    {x.toUpperCase()}
                  </option>
                ))}
            </select>
            <input
              aria-label="Data inicial"
              type="date"
              value={filters.start || ""}
              onChange={(e) => filter("start", e.target.value)}
            />
            <input
              aria-label="Data final"
              type="date"
              value={filters.end || ""}
              onChange={(e) => filter("end", e.target.value)}
            />
            {filters.start && filters.end && filters.start > filters.end && (
              <small role="alert" style={{ gridColumn: "1 / -1", color: "var(--ic-danger, #b42318)" }}>
                A data inicial é posterior à data final. Ajuste o período para ver resultados.
              </small>
            )}
          </div>
        )}
        <div className="acervo-bar">
          <b>{filtered.length} documento(s)</b>
          <button
            onClick={() => {
              setFilters(blank);
              setCategory("");
              setSearch("");
              setPage(1);
            }}
          >
            Limpar filtros
          </button>
        </div>
        {loading ? (
          <p>Carregando…</p>
        ) : !filtered.length ? (
          <p>Nenhum documento encontrado.</p>
        ) : (
          filtered.slice((current - 1) * limit, current * limit).map((item) => (
            <details key={item.id}>
              <summary>
                <strong>{item.title}</strong>
                <span>{labelOf(categories, item.category)}</span>
                <time>{dateKey(item).split("-").reverse().join("/")}</time>
                <b>{ext(item.fileName).toUpperCase()}</b>
              </summary>
              <div className="acervo-detalhe">
                {item.fileName} · {bytes(item.fileSize)} ·{" "}
                {labelOf(visibilities, item.visibility)}
                {item.apartmentId && (
                  <p>
                    Unidade ·{" "}
                    {unitName(
                      units.find((a) => a.id === item.apartmentId) || {},
                    ) || "Arquivada"}
                  </p>
                )}
                {item.residentId && (
                  <p>
                    Morador ·{" "}
                    {personName(
                      people.find((a) => a.id === item.residentId) || {
                        name: "Arquivado",
                      },
                    )}
                  </p>
                )}
                {item.providerAccessId && manager && (
                  <p>
                    Serviço ·{" "}
                    {(() => { const a = services.find((x) => x.id === item.providerAccessId); return a ? serviceName(a) : "Arquivado"; })()}
                  </p>
                )}
                {item.description && <p>{item.description}</p>}
                <div className="acervo-bar">
                  <button onClick={() => preview(item)}>Visualizar</button>
                  <button onClick={() => download(item)}>Baixar</button>
                  {manager && (
                    <>
                      <button disabled={saving} onClick={() => edit(item)}>
                        Editar
                      </button>
                      <button
                        disabled={saving}
                        onClick={() => remove(item.id, item.title)}
                      >
                        Remover
                      </button>
                    </>
                  )}
                </div>
              </div>
            </details>
          ))
        )}
        <div className="acervo-bar">
          <select
            aria-label="Itens por página"
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
          >
            {[10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n} por página
              </option>
            ))}
          </select>
          <button disabled={current === 1} onClick={() => setPage(current - 1)}>
            Anterior
          </button>
          <span>
            {current} / {pages}
          </span>
          <button
            disabled={current === pages}
            onClick={() => setPage(current + 1)}
          >
            Próxima
          </button>
        </div>
      </section>
    </div>
  );
}
function F({ label, full = false, children }) {
  return (
    <div className={`icm-field${full ? " icm-field-full" : ""}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}
