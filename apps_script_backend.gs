/**
 * BACKEND GRATUITO — GOOGLE APPS SCRIPT (Gmail Institucional + Google Agenda)
 * Como implantar:
 * 1. Acesse https://script.google.com com sua conta Google institucional.
 * 2. Crie um novo projeto, cole este código e salve.
 * 3. Em "Implantar" > "Nova implantação" > Tipo: "App da Web".
 * 4. Executar como: "Eu" | Quem pode acessar: "Qualquer pessoa" (protegido pelo TOKEN abaixo).
 * 5. Copie a URL gerada e cole na aba "Config" do seu PWA no GitHub Pages.
 */

const API_TOKEN = "ALTERE_ESTE_TOKEN_SECRETO_2027";
const MAX_EMAILS = 15;

function doGet(e) {
  if (!e || e.parameter.token !== API_TOKEN) {
    return jsonResponse({ ok: false, erro: "Token inválido" });
  }
  const acao = e.parameter.acao || "resumo";

  if (acao === "emails") {
    return jsonResponse({ ok: true, itens: listarEmailsNaoLidos() });
  }
  if (acao === "agenda") {
    return jsonResponse({ ok: true, eventos: listarProximosEventos() });
  }
  return jsonResponse({
    ok: true,
    emails: listarEmailsNaoLidos(),
    eventos: listarProximosEventos()
  });
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    if (payload.token !== API_TOKEN) {
      return jsonResponse({ ok: false, erro: "Token inválido" });
    }

    if (payload.acao === "aprovar_email") {
      // Envia a resposta curada pelo professor e marca thread como lida
      const thread = GmailApp.getThreadById(payload.threadId);
      if (!thread) return jsonResponse({ ok: false, erro: "Thread não encontrada" });
      thread.reply(payload.corpoResposta);
      thread.markRead();
      return jsonResponse({ ok: true, mensagem: "E-mail respondido com sucesso!" });
    }

    if (payload.acao === "criar_evento") {
      const cal = CalendarApp.getDefaultCalendar();
      const inicio = new Date(payload.inicioISO);
      const fim = new Date(payload.fimISO);
      const ev = cal.createEvent(payload.titulo, inicio, fim, {
        description: payload.descricao || "Criado via Dâmocles — Secretário Executivo PWA"
      });
      return jsonResponse({ ok: true, eventId: ev.getId() });
    }

    return jsonResponse({ ok: false, erro: "Ação desconhecida" });
  } catch (err) {
    return jsonResponse({ ok: false, erro: err.toString() });
  }
}

function listarEmailsNaoLidos() {
  const threads = GmailApp.search("is:unread in:inbox", 0, MAX_EMAILS);
  return threads.map((t) => {
    const msg = t.getMessages()[t.getMessageCount() - 1];
    const assunto = t.getFirstMessageSubject() || "(Sem assunto)";
    const remetente = msg.getFrom();
    const trecho = msg.getPlainBody().substring(0, 400);
    return {
      id: t.getId(),
      origem: "email",
      frente: classificarFrente(assunto + " " + trecho),
      semaforo: "amarelo",
      remetente: remetente,
      assunto: assunto,
      mensagem: trecho,
      rascunho: gerarRascunhoBase(assunto, remetente),
      data: msg.getDate().toISOString()
    };
  });
}

function listarProximosEventos() {
  const agora = new Date();
  const daqui30Dias = new Date(agora.getTime() + 30 * 24 * 60 * 60 * 1000);
  const eventos = CalendarApp.getDefaultCalendar().getEvents(agora, daqui30Dias);
  return eventos.map((ev) => ({
    id: ev.getId(),
    titulo: ev.getTitle(),
    inicio: ev.getStartTime().toISOString(),
    fim: ev.getEndTime().toISOString(),
    descricao: ev.getDescription() || ""
  }));
}

function classificarFrente(texto) {
  const t = texto.toLowerCase();
  if (t.includes("uapi")) return "uapi";
  if (t.includes("parfor")) return "parfor";
  if (t.includes("mestrado") || t.includes("ppgsc") || t.includes("disserta")) return "mestrado";
  if (t.includes("nexosfera") || t.includes("artigo") || t.includes("parecer") || t.includes("revista")) return "nexosfera";
  return "geografia";
}

function gerarRascunhoBase(assunto, remetente) {
  return "Prezado(a),\n\nRecebi sua mensagem referente a \"" + assunto + "\". Já estou verificando a demanda e retorno em breve com o encaminhamento adequado.\n\nAtenciosamente,\nProf. Dr. Daniel César Menêses de Carvalho\nUESPI";
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
