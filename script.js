// === 1. Importações e helpers ===
import { ENDPOINT_CONVERSA, ENDPOINT_LOGS, ENDPOINT_SALVAR } from './config.js';

const els = {
  sessionInput: document.getElementById('sessionId'),
  btnLoad: document.getElementById('btnLoad'),
  btnRefresh: document.getElementById('btnRefresh'),
  btnClear: document.getElementById('btnClear'),
  status: document.getElementById('status'),
  messages: document.getElementById('messages'),
  // Header actions
  btnVerLogs: document.getElementById('btnVerLogs'),
  btnCopiar: document.getElementById('btnCopiar'),
  btnBaixar: document.getElementById('btnBaixar'),
  btnSalvarDrive: document.getElementById('btnSalvarDrive'),
  // Modal logs
  modalLogs: document.getElementById('modalLogs'),
  fecharModal: document.getElementById('fecharModal'),
  conteudoLogs: document.getElementById('conteudoLogs'),
};

let lastSessionId = localStorage.getItem('cacto:lastSessionId') || '';
let currentMessages = [];
if (lastSessionId) {
  els.sessionInput.value = lastSessionId;
}

function setStatus(text, type = 'info') {
  els.status.textContent = text || '';
  els.status.dataset.type = type;
}

function clearMessages() {
  els.messages.innerHTML = '';
  currentMessages = [];
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatWhatsappMarkup(raw) {
  if (raw == null) return '';
  const text = escapeHtml(String(raw));
  // *bold*, _italic_, ~strike~
  const bold = text.replace(/(^|[\s])\*([^*]+?)\*/g, '$1<b>$2</b>');
  const italic = bold.replace(/(^|[\s])_([^_]+?)_/g, '$1<i>$2</i>');
  const strike = italic.replace(/(^|[\s])~([^~]+?)~/g, '$1<s>$2</s>');
  return strike.replaceAll('\n', '<br>');
}

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return String(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function normalizeMessages(payload) {
  // === Normaliza para {quem, texto, timestamp}
  if (!payload) return [];
  const arr = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.messages)
    ? payload.messages
    : Array.isArray(payload?.conversas)
    ? payload.conversas
    : [];

  return arr.map((m) => {
    const quem = m.quem || m.role || m.sender || 'system';
    const texto = m.texto ?? m.text ?? m.message ?? m.mensagem ?? '';
    const timestamp = m.timestamp || m.time || m.date || m.created_at || m.createdAt || null;
    return { quem, texto, timestamp };
  });
}

function renderMessage({ quem, texto, timestamp }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'msg-wrapper';

  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  const role = String(quem || '').toLowerCase();
  if (role === 'user') {
    wrapper.classList.add('align-right');
    bubble.classList.add('user');
  } else if (role === 'agent') {
    wrapper.classList.add('align-left');
    bubble.classList.add('agent');
  } else {
    wrapper.classList.add('align-center');
    bubble.classList.add('system');
  }

  const content = document.createElement('div');
  content.className = 'content';
  content.innerHTML = formatWhatsappMarkup(texto);

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = fmtTime(timestamp);

  bubble.appendChild(content);
  bubble.appendChild(meta);
  wrapper.appendChild(bubble);
  els.messages.appendChild(wrapper);
}

function scrollToBottom() {
  els.messages.scrollTo({ top: els.messages.scrollHeight, behavior: 'smooth' });
}

// === 2. Funções principais de conversa ===
async function fetchConversa(sessionId) {
  if (!sessionId) {
    setStatus('Informe um session_id para carregar.', 'warn');
    els.sessionInput.focus();
    return;
  }

  setStatus('Carregando conversa…');
  els.btnLoad.disabled = true;
  els.btnRefresh.disabled = true;

  try {
    const url = `${ENDPOINT_CONVERSA}?session_id=${encodeURIComponent(sessionId)}`;
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const msgs = normalizeMessages(data);
    clearMessages();
    if (!msgs.length) {
      setStatus('Nenhuma mensagem encontrada para este session_id.', 'info');
      return;
    }

    currentMessages = msgs;
    msgs.forEach(renderMessage);
    scrollToBottom();
    setStatus(`Carregado: ${msgs.length} mensagens.`, 'ok');
  } catch (err) {
    console.error(err);
    setStatus(`Falha ao carregar: ${err.message}`, 'error');
  } finally {
    els.btnLoad.disabled = false;
    els.btnRefresh.disabled = false;
  }
}

// === 3. Funções de logs ===
function toggleModal(show) {
  if (show) {
    els.modalLogs.classList.remove('hidden');
    els.modalLogs.setAttribute('aria-hidden', 'false');
  } else {
    els.modalLogs.classList.add('hidden');
    els.modalLogs.setAttribute('aria-hidden', 'true');
  }
}

function renderLogsLegacy(logs) {
  if (!Array.isArray(logs) || !logs.length) {
    els.conteudoLogs.innerHTML = '<div class="log-item">Nenhum log encontrado.</div>';
    return;
  }

  const parts = logs.map((item) => {
    const tool = escapeHtml(item.tool ?? '—');
    const time = item.timestamp ? new Date(item.timestamp) : null;
    const timeStr = time && !isNaN(time.getTime()) ? time.toLocaleString() : escapeHtml(item.timestamp ?? '');
    const entrada = escapeHtml(JSON.stringify(item.entrada ?? {}, null, 2));
    const saida = escapeHtml(JSON.stringify(item.saida ?? {}, null, 2));
    return `
      <div class="log-item">
        <div class="log-header">
          <div class="log-tool">${tool}</div>
          <div class="log-time">${timeStr}</div>
        </div>
        <div>
          <div><b>Entrada</b></div>
          <pre class="log-json">${entrada}</pre>
        </div>
        <div>
          <div><b>Saída</b></div>
          <pre class="log-json">${saida}</pre>
        </div>
      </div>
    `;
  });

  els.conteudoLogs.innerHTML = parts.join('\n');
}

async function verLogs() {
  const id = (els.sessionInput.value || lastSessionId || '').trim();
  if (!id) {
    setStatus('Para ver logs, informe um session_id.', 'warn');
    els.sessionInput.focus();
    return;
  }
  setStatus('Carregando logs…');
  const url = `${ENDPOINT_LOGS}?session_id=${encodeURIComponent(id)}`;

  try {
    let data;
    try {
      const res = await fetch(url, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch (errDireto) {
      console.warn('🔁 Tentando via proxy por CORS...', errDireto);
      const proxyUrl = 'https://cors-anywhere.herokuapp.com/';
      const proxied = await fetch(proxyUrl + url, { method: 'GET' });
      if (!proxied.ok) throw new Error(`HTTP ${proxied.status}`);
      data = await proxied.json();
    }

    renderLogs(data);
    toggleModal(true);
    setStatus('Logs carregados.', 'ok');
    console.log('✅ Logs carregados com sucesso');
  } catch (e) {
    console.error('❌ Erro ao buscar logs:', e);
    setStatus(`Falha ao carregar logs: ${e.message}`, 'error');
    alert('Erro ao buscar logs. Tente novamente ou verifique a conexão com o servidor.');
  }
}

// === 4. Funções de exportação ===
const roleLabel = (role) => {
  const r = String(role || '').toLowerCase();
  if (r === 'user') return '**👤 Cliente:**';
  if (r === 'agent') return '**🤖 Agente:**';
  return '**⚙️ Sistema:**';
};

function toMarkdown(messages) {
  if (!Array.isArray(messages) || !messages.length) return '';
  return messages
    .map((m) => `${roleLabel(m.quem)} ${String(m.texto ?? '').replaceAll('\r', '')}`)
    .join('\n');
}

async function copiarMarkdown() {
  const md = toMarkdown(currentMessages);
  if (!md) {
    setStatus('Nada para copiar. Carregue uma conversa.', 'warn');
    return;
  }
  try {
    await navigator.clipboard.writeText(md);
    setStatus('Markdown copiado para a área de transferência.', 'ok');
  } catch (e) {
    console.error(e);
    setStatus('Não foi possível copiar. Verifique permissões.', 'error');
  }
}

function baixarMarkdown() {
  const md = toMarkdown(currentMessages);
  if (!md) {
    setStatus('Nada para baixar. Carregue uma conversa.', 'warn');
    return;
  }
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const ts = new Date().toISOString().replaceAll(':', '-');
  a.href = url;
  a.download = `conversa_${ts}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  setStatus('Arquivo Markdown gerado para download.', 'ok');
}

// === 5. Funções de integração Drive ===
async function salvarNoDrive() {
  const id = (els.sessionInput.value || lastSessionId || '').trim();
  if (!id) {
    setStatus('Para salvar, informe um session_id.', 'warn');
    els.sessionInput.focus();
    return;
  }
  const md = toMarkdown(currentMessages);
  if (!md) {
    setStatus('Nada para salvar. Carregue uma conversa.', 'warn');
    return;
  }
  setStatus('Enviando conversa para o Drive…');
  try {
    const res = await fetch(ENDPOINT_SALVAR, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: id, conteudo_md: md }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    setStatus('✅ Conversa salva no Drive com sucesso!', 'ok');
  } catch (e) {
    console.error(e);
    setStatus('❌ Erro ao salvar no Drive.', 'error');
  }
}

// === 6. Eventos e inicialização ===
els.btnLoad.addEventListener('click', () => {
  const id = els.sessionInput.value.trim();
  lastSessionId = id;
  localStorage.setItem('cacto:lastSessionId', id);
  fetchConversa(id);
});

els.btnRefresh.addEventListener('click', () => {
  const id = els.sessionInput.value.trim() || lastSessionId;
  if (!id) {
    setStatus('Nada para atualizar: informe um session_id.', 'warn');
    return;
  }
  fetchConversa(id);
});

els.btnClear.addEventListener('click', () => {
  clearMessages();
  setStatus('Histórico limpo.', 'ok');
});

els.sessionInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    els.btnLoad.click();
  }
});

// Header actions
els.btnVerLogs?.addEventListener('click', verLogs);
els.btnCopiar?.addEventListener('click', copiarMarkdown);
els.btnBaixar?.addEventListener('click', baixarMarkdown);
els.btnSalvarDrive?.addEventListener('click', salvarNoDrive);

// Modal controls
els.fecharModal?.addEventListener('click', () => toggleModal(false));
els.modalLogs?.addEventListener('click', (e) => {
  if (e.target === els.modalLogs) toggleModal(false);
});

// --- Override da renderização de logs com numeração e formatação ---
function renderLogs(raw) {
  console.log('📋 Logs recebidos para renderizar:', raw);

  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (!list.length) {
    els.conteudoLogs.innerHTML = '<div class="log-item">Nenhum log encontrado.</div>';
    return;
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtDate = (ts) => {
    if (!ts) return '—';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return escapeHtml(String(ts));
    const dd = pad2(d.getDate());
    const mm = pad2(d.getMonth() + 1);
    const yyyy = d.getFullYear();
    const hh = pad2(d.getHours());
    const mi = pad2(d.getMinutes());
    return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
  };

  const parts = list.map((item, idx) => {
    const numero = `#${idx + 1}`;
    const ferramenta = escapeHtml(item.ferramenta ?? item.tool ?? '—');
    const when = fmtDate(item.timestamp);
    const argumentos = item.argumentos ?? item.entrada ?? {};
    const resultado = item.resultado ?? item.saida ?? {};

    const entradaStr = escapeHtml(JSON.stringify(argumentos ?? {}, null, 2));
    const saidaStr = escapeHtml(JSON.stringify(resultado ?? {}, null, 2));

    return `
      <div class="log-item">
        <div class="log-header">
          <div class="log-num">${numero}</div>
          <div class="log-tool">🛠️ ${ferramenta}</div>
          <div class="log-time">${when}</div>
        </div>
        <div class="log-section">
          <div><b>Entrada</b></div>
          <pre class="code">${entradaStr}</pre>
        </div>
        <div class="log-section">
          <div><b>Saída</b></div>
          <pre class="code">${saidaStr}</pre>
        </div>
      </div>
    `;
  });

  els.conteudoLogs.innerHTML = parts.join('\n');
}
