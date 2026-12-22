/**
 * DÂMOCLES — BACKEND BLINDADO (GOOGLE APPS SCRIPT)
 * Protocolo de Segurança v2.0:
 * - Zero exposição de token em URL (doGet bloqueado; toda comunicação via POST).
 * - Proteção contra força bruta e abuso (Rate Limit via CacheService).
 * - Comparação de token em tempo constante (evita timing attacks).
 * - Curadoria humana obrigatória: nenhum e-mail é enviado sem ação explícita autenticada.
 *
 * COMO IMPLANTAR:
 * 1. Acesse https://script.google.com na sua conta Google institucional.
 * 2. Crie um projeto, cole este código e salve.
 * 3. Vá em Configurações do Projeto (engrenagem) > Propriedades do Script > Adicionar propriedade:
 *    Chave: DAMOCLES_API_TOKEN | Valor: [crie uma senha forte de 32+ caracteres]
 * 4. Implantar > Nova implantação > App da Web | Executar como: "Eu" | Acesso: "Qualquer pessoa".
 * 5. Cole a URL e o Token no Cofre do Dâmocles (aba Config do PWA).
 */

const MAX_EMAILS = 15;
const MAX_REQ_POR_MINUTO = 20;
const MAX_FALHAS_BLOQUEIO = 5;

function doGet() {
  return jsonResponse({ ok: false, erro: "Acesso GET desativado por segurança. Utilize POST." });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, erro: "Requisição vazia." });
    }

    const cache = CacheService.getScriptCache();
    if (cache.get("damocles_lock")) {
      return jsonResponse({ ok: false, erro: "Acesso temporariamente bloqueado por excesso de falhas." });
    }

    const reqCount = parseInt(cache.get("damocles_rate") || "0", 10);
    if (reqCount >= MAX_REQ_POR_MINUTO) {
      return jsonResponse({ ok: false, erro: "Limite de requisições excedido. Aguarde 1 minuto." });
    }
    cache.put("damocles_rate", String(reqCount + 1), 60);

    const payload = JSON.parse(e.postData.contents);
    const tokenSalvo = PropertiesService.getScriptProperties().getProperty("DAMOCLES_API_TOKEN");

    if (!tokenSalvo || !comparacaoSegura(String(payload.token || ""), tokenSalvo)) {
      const falhas = parseInt(cache.get("damocles_fail") || "0", 10) + 1;
      cache.put("damocles_fail", String(falhas), 600);
      if (falhas >= MAX_FALHAS_BLOQUEIO) {
        cache.put("damocles_lock", "1", 900);
      }
      return jsonResponse({ ok: false, erro: "Não autorizado." });
    }

    cache.remove("damocles_fail");
    const acao = String(payload.acao || "");

    if (acao === "sincronizar") {
      return jsonResponse({
        ok: true,
        emails: listarEmailsNaoLidos(),
        eventos: listarProximosEventos()
      });
    }

    if (acao === "aprovar_email") {
      const threadId = String(payload.threadId || "").trim();
      const corpo = String(payload.corpoResposta || "").trim().substring(0, 5000);
      if (!threadId || !corpo) return jsonResponse({ ok: false, erro: "Dados incompletos." });
      const thread = GmailApp.getThreadById(threadId);
      if (!thread) return jsonResponse({ ok: false, erro: "Thread não encontrada." });
      thread.reply(corpo);
      thread.markRead();
      return jsonResponse({ ok: true, mensagem: "E-mail respondido com sucesso!" });
    }

    if (acao === "criar_evento") {
      const cal = CalendarApp.getDefaultCalendar();
      const titulo = String(payload.titulo || "").trim().substring(0, 200);
      const inicio = new Date(payload.inicioISO);
      const fim = new Date(payload.fimISO);
      if (!titulo || isNaN(inicio.getTime()) || isNaN(fim.getTime())) {
        return jsonResponse({ ok: false, erro: "Parâmetros de evento inválidos." });
      }
      const ev = cal.createEvent(titulo, inicio, fim, {
        description: String(payload.descricao || "Criado via Dâmocles PWA").substring(0, 1000)
      });
      return jsonResponse({ ok: true, eventId: ev.getId() });
    }

    return jsonResponse({ ok: false, erro: "Ação não permitida." });
  } catch (err) {
    return jsonResponse({ ok: false, erro: "Erro interno no processamento." });
  }
}

function comparacaoSegura(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function listarEmailsNaoLidos() {
  const threads = GmailApp.search("is:unread in:inbox", 0, MAX_EMAILS);
  return threads.map((t) => {
    const msg = t.getMessages()[t.getMessageCount() - 1];
    const assunto = (t.getFirstMessageSubject() || "(Sem assunto)").substring(0, 200);
    const remetente = (msg.getFrom() || "").substring(0, 150);
    const trecho = (msg.getPlainBody() || "").substring(0, 400);
    return {
      id: t.getId(),
      origem: "email",
      frente: classificarFrente(assunto + " " + trecho),
      semaforo: "amarelo",
      remetente: remetente,
      assunto: assunto,
      mensagem: trecho,
      rascunho: gerarRascunhoBase(assunto),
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
    descricao: (ev.getDescription() || "").substring(0, 300)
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

function gerarRascunhoBase(assunto) {
  return 'Prezado(a),\n\nRecebi sua mensagem referente a "' + assunto + '". Já estou verificando a demanda e retorno em breve com o encaminhamento adequado.\n\nAtenciosamente,\nProf. Dr. Daniel César Menêses de Carvalho\nUESPI';
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
