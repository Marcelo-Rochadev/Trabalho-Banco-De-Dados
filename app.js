/* ---------- Conexão (Supabase > Project Settings > API) ---------- */
const SUPABASE_URL = "https://zaopleronvntsfmviukp.supabase.co";
const SUPABASE_KEY = "sb_publishable_LVDl2Yx0k8xY7xrVIy5-oQ_47D-wjJ_";
const configurado = SUPABASE_URL.startsWith("http");
const db = configurado ? supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const $ = (id) => document.getElementById(id);
const fmtData = (d) => (d ? d.split("-").reverse().join("/") : "-");
// Campo em branco vira null (assim o NOT NULL do banco é quem recusa)
const txt = (id) => $(id).value.trim() || null;

/* ---------- Mensagens e tratamento de restrições ---------- */
function aviso(texto, tipo) {
  const a = $("aviso");
  a.textContent = texto;
  a.className = `aviso ${tipo}`;
}

const CAMPOS = { nome: "Nome", documento: "Documento", id_categoria: "Categoria", id_doacao: "Doação", un_medida: "Unidade de medida" };

// Traduz o código de erro do Postgres para uma mensagem clara.
// contexto: nome da entidade quando o erro vem de uma exclusão ("doador", "alimento")
function mensagemDeErro(error, contexto) {
  switch (error.code) {
    case "23503": // foreign_key_violation
      return contexto
        ? `Não é possível excluir: existem registros vinculados a este ${contexto}.`
        : "Registro relacionado não encontrado. Escolha uma opção válida da lista.";
    case "23502": { // not_null_violation
      const col = /column "([^"]+)"/.exec(error.message)?.[1];
      return col ? `O campo "${CAMPOS[col] ?? col}" é obrigatório.` : "Preencha todos os campos obrigatórios.";
    }
    case "23505": return "Já existe um doador cadastrado com esse documento."; // unique_violation
    case "22001": return "Um dos textos é longo demais para o campo.";         // string_data_right_truncation
    case "42501": return "Sem permissão no banco (RLS).";                      // insufficient_privilege
    default: return `Erro inesperado: ${error.message}`;
  }
}

function criar(tag, texto, classe) {
  const e = document.createElement(tag);
  if (texto !== undefined) e.textContent = texto;
  if (classe) e.className = classe;
  return e;
}

function botao(texto, classe, fn) {
  const b = criar("button", texto, classe);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}

function preencher(tbody, linhas, colunas) {
  if (linhas.length === 0) {
    const td = criar("td", "Nenhum registro.", "vazio");
    td.colSpan = colunas;
    const tr = criar("tr"); tr.append(td);
    tbody.replaceChildren(tr);
  } else {
    tbody.replaceChildren(...linhas);
  }
}

const avisoConfig = () => aviso("Cole a URL e a anon key do Supabase nas duas primeiras linhas do app.js.", "erro");

/* ---------- Abas ---------- */
function mostrarAba(nome) {
  ["doadores", "alimentos"].forEach((n) => {
    $(`sec-${n}`).hidden = n !== nome;
    $(`aba-${n}`).setAttribute("aria-selected", String(n === nome));
  });
  aviso("", "");
  if (!configurado) return avisoConfig();
  nome === "doadores" ? carregarDoadores() : carregarAlimentos();
}
$("aba-doadores").addEventListener("click", () => mostrarAba("doadores"));
$("aba-alimentos").addEventListener("click", () => mostrarAba("alimentos"));

/* =================== DOADORES =================== */
async function carregarDoadores() {
  // READ: doacao(count) traz a quantidade de doações de cada doador
  const { data, error } = await db.from("doador")
    .select("id_doador, nome, endereco, documento, telefone, tipo, doacao(count)").order("nome");
  if (error) return aviso(mensagemDeErro(error), "erro");

  preencher($("lista-doadores"), data.map((d) => {
    const tr = criar("tr");
    const acoes = criar("td", undefined, "acoes");
    acoes.append(botao("Editar", "", () => editarDoador(d)), botao("Excluir", "del", () => excluirDoador(d)));
    tr.append(criar("td", d.id_doador), criar("td", d.nome), criar("td", d.documento), criar("td", d.telefone ?? "-"),
      criar("td", d.tipo ?? "-"), criar("td", d.doacao?.[0]?.count ?? 0), acoes);
    return tr;
  }), 7);
}

function editarDoador(d) {
  $("d-id").value = d.id_doador; $("d-nome").value = d.nome; $("d-documento").value = d.documento;
  $("d-endereco").value = d.endereco ?? ""; $("d-telefone").value = d.telefone ?? ""; $("d-tipo").value = d.tipo ?? "";
  $("d-salvar").textContent = "Salvar alterações"; $("d-cancelar").hidden = false;
}
function limparDoador() {
  $("form-doador").reset(); $("d-id").value = "";
  $("d-salvar").textContent = "Cadastrar"; $("d-cancelar").hidden = true;
}
$("d-cancelar").addEventListener("click", limparDoador);

$("form-doador").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const registro = { nome: txt("d-nome"), documento: txt("d-documento"), endereco: txt("d-endereco"),
    telefone: txt("d-telefone"), tipo: $("d-tipo").value || null };
  const id = $("d-id").value;
  const { error } = id
    ? await db.from("doador").update(registro).eq("id_doador", id)   // UPDATE
    : await db.from("doador").insert(registro);                      // CREATE
  if (error) return aviso(mensagemDeErro(error), "erro");
  aviso(id ? "Doador atualizado." : "Doador cadastrado.", "ok");
  limparDoador(); carregarDoadores();
});

async function excluirDoador(d) {
  if (!confirm(`Excluir o doador "${d.nome}"?`)) return;
  const { error } = await db.from("doador").delete().eq("id_doador", d.id_doador);  // DELETE
  if (error) return aviso(mensagemDeErro(error, "doador"), "erro");
  aviso("Doador excluído.", "ok"); carregarDoadores();
}

/* =================== ALIMENTOS =================== */
// Os selects de categoria e doação vêm do banco (a FK nunca é digitada)
async function carregarSelects() {
  const [cat, doa] = await Promise.all([
    db.from("categoria").select("id_categoria, nome").order("nome"),
    db.from("doacao").select("id_doacao, data, doador(nome)").order("id_doacao"),
  ]);
  if (cat.error) return aviso(mensagemDeErro(cat.error), "erro");
  if (doa.error) return aviso(mensagemDeErro(doa.error), "erro");
  $("a-categoria").replaceChildren(new Option("Selecione...", ""),
    ...cat.data.map((c) => new Option(c.nome, c.id_categoria)));
  $("a-doacao").replaceChildren(new Option("Selecione...", ""),
    ...doa.data.map((d) => new Option(`#${d.id_doacao} · ${fmtData(d.data)} · ${d.doador?.nome ?? "-"}`, d.id_doacao)));
}

// Marca a validade: vencido, ou vence em X dias (30 dias ou menos)
function celulaValidade(validade) {
  const td = criar("td", fmtData(validade));
  if (!validade) return td;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dias = Math.round((new Date(`${validade}T00:00:00`) - hoje) / 86400000);
  if (dias < 0) td.append(criar("span", "vencido", "tag vencido"));
  else if (dias <= 30) td.append(criar("span", dias === 0 ? "vence hoje" : `vence em ${dias} ${dias === 1 ? "dia" : "dias"}`, "tag breve"));
  return td;
}

async function carregarAlimentos() {
  await carregarSelects();
  // JOIN duplo: categoria(nome) e doacao(..., doador(nome)) pelas chaves estrangeiras
  const { data, error } = await db.from("alimentos")
    .select("id_alimentos, id_categoria, id_doacao, nome, validade, un_medida, categoria(nome), doacao(id_doacao, data, doador(nome))")
    .order("nome");
  if (error) return aviso(mensagemDeErro(error), "erro");

  preencher($("lista-alimentos"), data.map((a) => {
    const tr = criar("tr");
    const acoes = criar("td", undefined, "acoes");
    acoes.append(botao("Editar", "", () => editarAlimento(a)), botao("Excluir", "del", () => excluirAlimento(a)));
    const doacao = a.doacao ? `#${a.doacao.id_doacao} · ${fmtData(a.doacao.data)} · ${a.doacao.doador?.nome ?? "-"}` : "-";
    tr.append(criar("td", a.id_alimentos), criar("td", a.nome), criar("td", a.categoria?.nome ?? "-"), criar("td", doacao),
      celulaValidade(a.validade), criar("td", a.un_medida), acoes);
    return tr;
  }), 7);
}

function editarAlimento(a) {
  $("a-id").value = a.id_alimentos; $("a-categoria").value = a.id_categoria; $("a-doacao").value = a.id_doacao;
  $("a-nome").value = a.nome; $("a-validade").value = a.validade ?? ""; $("a-unidade").value = a.un_medida;
  $("a-salvar").textContent = "Salvar alterações"; $("a-cancelar").hidden = false;
}
function limparAlimento() {
  $("form-alimento").reset(); $("a-id").value = "";
  $("a-salvar").textContent = "Cadastrar"; $("a-cancelar").hidden = true;
}
$("a-cancelar").addEventListener("click", limparAlimento);

$("form-alimento").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const registro = { id_categoria: $("a-categoria").value || null, id_doacao: $("a-doacao").value || null,
    nome: txt("a-nome"), validade: $("a-validade").value || null, un_medida: $("a-unidade").value || null };
  const id = $("a-id").value;
  const { error } = id
    ? await db.from("alimentos").update(registro).eq("id_alimentos", id)
    : await db.from("alimentos").insert(registro);
  if (error) return aviso(mensagemDeErro(error), "erro");
  aviso(id ? "Alimento atualizado." : "Alimento cadastrado.", "ok");
  limparAlimento(); carregarAlimentos();
});

async function excluirAlimento(a) {
  if (!confirm(`Excluir o alimento "${a.nome}"?`)) return;
  const { error } = await db.from("alimentos").delete().eq("id_alimentos", a.id_alimentos);
  if (error) return aviso(mensagemDeErro(error, "alimento"), "erro");
  aviso("Alimento excluído.", "ok"); carregarAlimentos();
}

/* ---------- Início ---------- */
configurado ? carregarDoadores() : avisoConfig();