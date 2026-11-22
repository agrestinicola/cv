/**
 * Richieste di CV e contatti dal sito www.nicolaagresti.it
 *
 * Il modulo "Contatti" del sito invia qui nome, email, azienda e richiesta.
 * Lo script:
 *   1. registra la richiesta nel Foglio Google a cui è collegato;
 *   2. ti manda un'email di avviso;
 *   3. invia CV e/o numero di telefono al richiedente: subito (INVIO_AUTOMATICO = true)
 *      oppure quando premi "Invia" nell'email di avviso (INVIO_AUTOMATICO = false).
 *
 * Configurazione: vedi ISTRUZIONI.md nella stessa cartella.
 * ATTENZIONE: questo file è pubblico su GitHub. Compila CONFIG solo nell'editor di Apps Script.
 */

// ===================== CONFIGURAZIONE =====================
const CONFIG = {
  EMAIL_NOTIFICHE: 'INSERISCI_LA_TUA_EMAIL',        // dove ricevi gli avvisi delle richieste
  EMAIL_RISPOSTA: 'nicola@nicolaagresti.it',        // indirizzo a cui rispondono i destinatari
  TELEFONO: 'INSERISCI_IL_NUMERO_DI_TELEFONO',      // inviato solo a chi lo richiede
  ID_FILE_CV: 'INSERISCI_ID_DEL_CV_SU_DRIVE',       // dal link di Drive: .../file/d/QUESTO_ID/view
  NOME_FILE_CV: 'CV_Nicola_Agresti.pdf',            // nome dell'allegato
  INVIO_AUTOMATICO: false,                          // false = approvi tu ogni invio dall'email di avviso
  CONSERVAZIONE_MESI: 12,                           // dopo questo periodo le richieste vengono cancellate
  MAX_RICHIESTE_ORA: 20,                            // limite anti-abuso per tutto il modulo
  NOME_FOGLIO: 'Richieste'
};
// ==========================================================

const INTESTAZIONI = ['Data', 'ID', 'Nome', 'Email', 'Azienda', 'Richiesta', 'Messaggio', 'Stato', 'Gestita il'];
const COL = { DATA: 1, ID: 2, NOME: 3, EMAIL: 4, AZIENDA: 5, RICHIESTA: 6, MESSAGGIO: 7, STATO: 8, GESTITA: 9 };
const IN_ATTESA = 'In attesa';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Da eseguire una volta dall'editor (e di nuovo se cambi foglio o file del CV). */
function setup() {
  if (!EMAIL_RE.test(CONFIG.EMAIL_NOTIFICHE)) throw new Error('Imposta EMAIL_NOTIFICHE in CONFIG.');
  if (CONFIG.TELEFONO.indexOf('INSERISCI') === 0) throw new Error('Imposta TELEFONO in CONFIG.');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('ID_FOGLIO', ss.getId());
  if (!props.getProperty('SEGRETO')) props.setProperty('SEGRETO', Utilities.getUuid() + Utilities.getUuid());

  const sh = ss.getSheetByName(CONFIG.NOME_FOGLIO) || ss.insertSheet(CONFIG.NOME_FOGLIO);
  if (sh.getLastRow() === 0) {
    sh.appendRow(INTESTAZIONI);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, INTESTAZIONI.length).setFontWeight('bold');
  }

  // Verifica che il CV sia leggibile (errore qui = ID_FILE_CV sbagliato)
  const cv = DriveApp.getFileById(CONFIG.ID_FILE_CV);

  // Pulizia automatica giornaliera delle richieste più vecchie
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'pulizia')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('pulizia').timeBased().everyDays(1).atHour(3).create();

  console.log('Configurazione completata. CV trovato: ' + cv.getName());
}

/** Riceve le richieste dal modulo del sito. */
function doPost(e) {
  try {
    const p = (e && e.parameter) || {};

    // Trappole per i bot: campo nascosto compilato o invio troppo rapido. Rispondiamo "ok" senza fare nulla.
    if (p.website) return json_({ ok: true, modalita: modalita_() });
    const t = Number(p.t || 0);
    if (t && Date.now() - t < 3000) return json_({ ok: true, modalita: modalita_() });

    const nome = pulisci_(p.nome, 100);
    const email = pulisci_(p.email, 200).toLowerCase();
    const azienda = pulisci_(p.azienda, 150);
    const messaggio = pulisci_(p.messaggio, 2000);
    const vuoleCv = p.cv === '1';
    const vuoleTel = p.telefono === '1';

    if (!nome || !EMAIL_RE.test(email)) return json_({ ok: false, errore: 'dati' });
    if (p.privacy !== '1') return json_({ ok: false, errore: 'privacy' });
    if (!vuoleCv && !vuoleTel && !messaggio) return json_({ ok: false, errore: 'vuota' });

    // Limiti anti-abuso: una richiesta ogni 10 minuti per indirizzo, massimo N all'ora in totale
    const cache = CacheService.getScriptCache();
    if (cache.get('email:' + email)) return json_({ ok: false, errore: 'troppe' });
    const inUltimaOra = Number(cache.get('ora') || 0);
    if (inUltimaOra >= CONFIG.MAX_RICHIESTE_ORA) return json_({ ok: false, errore: 'troppe' });
    cache.put('ora', String(inUltimaOra + 1), 3600);
    cache.put('email:' + email, '1', 600);

    const r = {
      id: Utilities.getUuid().slice(0, 8),
      nome: nome, email: email, azienda: azienda, messaggio: messaggio,
      vuoleCv: vuoleCv, vuoleTel: vuoleTel,
      richiesta: [vuoleCv ? 'CV' : '', vuoleTel ? 'Telefono' : ''].filter(String).join(', ') || 'Messaggio'
    };

    conLock_(() => foglio_().appendRow([
      new Date(), r.id, cella_(nome), cella_(email), cella_(azienda), r.richiesta, cella_(messaggio), IN_ATTESA, ''
    ]));

    let inviatoOra = false;
    if (CONFIG.INVIO_AUTOMATICO && (vuoleCv || vuoleTel) && MailApp.getRemainingDailyQuota() > 2) {
      inviaAlRichiedente_(r);
      aggiornaStato_(r.id, 'Inviato (automatico)');
      inviatoOra = true;
    }
    notifica_(r, inviatoOra);

    return json_({ ok: true, modalita: inviatoOra ? 'auto' : 'manuale' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, errore: 'server' });
  }
}

/** Link "Invia" / "Ignora" dell'email di avviso (con pagina di conferma). */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!p.azione) return pagina_('Modulo contatti attivo', '<p>Il servizio funziona correttamente.</p>');

  if (!p.id || !firmaValida_(p.id, p.firma)) {
    return pagina_('Link non valido', '<p>Il link è incompleto o non è stato generato da questo servizio.</p>');
  }
  const r = trovaRichiesta_(p.id);
  if (!r) return pagina_('Richiesta non trovata', '<p>Potrebbe essere già stata cancellata.</p>');
  if (r.stato !== IN_ATTESA) {
    return pagina_('Richiesta già gestita', '<p>Stato attuale: <strong>' + esc_(r.stato) + '</strong>.</p>');
  }

  const dettagli = '<p><strong>' + esc_(r.nome) + '</strong>' + (r.azienda ? ' (' + esc_(r.azienda) + ')' : '') +
    '<br>' + esc_(r.email) + '<br>Richiesta: ' + esc_(r.richiesta) + '</p>';

  // Primo click: solo conferma. Così eventuali anteprime automatiche dei link non inviano nulla.
  if (p.conferma !== '1') {
    const url = linkAzione_(p.azione, r.id) + '&conferma=1';
    const testo = p.azione === 'invia' ? 'Conferma e invia' : 'Conferma: ignora la richiesta';
    return pagina_(p.azione === 'invia' ? 'Inviare quanto richiesto?' : 'Ignorare la richiesta?',
      dettagli + '<p><a class="btn" target="_top" href="' + esc_(url) + '">' + testo + '</a></p>');
  }

  if (p.azione === 'invia') {
    if (!r.vuoleCv && !r.vuoleTel) return pagina_('Niente da inviare', '<p>La richiesta contiene solo un messaggio: rispondi direttamente via email.</p>');
    // Blocca la richiesta prima di inviare, così un doppio click non manda due email
    const presa = conLock_(() => {
      const x = trovaRichiesta_(r.id);
      if (!x || x.stato !== IN_ATTESA) return false;
      foglio_().getRange(x.riga, COL.STATO).setValue('Invio in corso');
      return true;
    });
    if (!presa) return pagina_('Richiesta già gestita', dettagli);
    inviaAlRichiedente_(r);
    aggiornaStato_(r.id, 'Inviato');
    return pagina_('Inviato', dettagli + '<p>Ho inviato ' + esc_(cosaInvio_(r)) + ' a ' + esc_(r.email) + '.</p>');
  }
  if (p.azione === 'ignora') {
    aggiornaStato_(r.id, 'Ignorata');
    return pagina_('Richiesta ignorata', dettagli);
  }
  return pagina_('Azione sconosciuta', '');
}

/** Cancella le richieste più vecchie di CONSERVAZIONE_MESI (eseguita ogni giorno). */
function pulizia() {
  const limite = new Date();
  limite.setMonth(limite.getMonth() - CONFIG.CONSERVAZIONE_MESI);
  conLock_(() => {
    const sh = foglio_();
    const dati = sh.getDataRange().getValues();
    for (let i = dati.length - 1; i >= 1; i--) {
      const d = dati[i][COL.DATA - 1];
      if (d instanceof Date && d < limite) sh.deleteRow(i + 1);
    }
  });
}

// ===================== FUNZIONI INTERNE =====================

function inviaAlRichiedente_(r) {
  const allegati = r.vuoleCv
    ? [DriveApp.getFileById(CONFIG.ID_FILE_CV).getBlob().setName(CONFIG.NOME_FILE_CV)]
    : [];
  const oggetto = r.vuoleCv ? 'Il CV di Nicola Agresti' : 'Il contatto telefonico di Nicola Agresti';
  const righe = [];
  if (r.vuoleCv) righe.push('il mio CV in allegato');
  if (r.vuoleTel) righe.push('il mio numero di telefono: ' + CONFIG.TELEFONO);

  const testo = 'Buongiorno ' + r.nome + ',\n\n' +
    "la ringrazio per l'interesse. Come richiesto, le invio " + righe.join(' e ') + '.\n\n' +
    'Per qualsiasi domanda può rispondere direttamente a questa email.\n\n' +
    'Cordiali saluti,\nNicola Agresti\nhttps://www.nicolaagresti.it';
  const html = '<p>Buongiorno ' + esc_(r.nome) + ',</p>' +
    "<p>la ringrazio per l'interesse. Come richiesto, le invio " + righe.map(esc_).join(' e ') + '.</p>' +
    '<p>Per qualsiasi domanda può rispondere direttamente a questa email.</p>' +
    '<p>Cordiali saluti,<br>Nicola Agresti<br><a href="https://www.nicolaagresti.it">www.nicolaagresti.it</a></p>';

  MailApp.sendEmail({
    to: r.email,
    subject: oggetto,
    body: testo,
    htmlBody: html,
    name: 'Nicola Agresti',
    replyTo: CONFIG.EMAIL_RISPOSTA,
    attachments: allegati
  });
}

function notifica_(r, giaInviato) {
  const chi = r.nome + (r.azienda ? ' (' + r.azienda + ')' : '');
  const foglioUrl = SpreadsheetApp.openById(idFoglio_()).getUrl();
  let azioni = '';
  if (giaInviato) {
    azioni = '<p>✅ Ho già inviato ' + esc_(cosaInvio_(r)) + ' in automatico.</p>';
  } else if (r.vuoleCv || r.vuoleTel) {
    azioni = '<p>' +
      '<a href="' + esc_(linkAzione_('invia', r.id)) + '" style="background:#6c3fd1;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Invia ' + esc_(cosaInvio_(r)) + '</a>' +
      '&nbsp;&nbsp;<a href="' + esc_(linkAzione_('ignora', r.id)) + '">Ignora</a></p>';
  } else {
    azioni = '<p>È solo un messaggio: rispondi a questa email per scrivere direttamente a ' + esc_(r.nome) + '.</p>';
  }

  const html =
    '<p><strong>' + esc_(chi) + '</strong> ha inviato una richiesta dal sito.</p>' +
    '<p>Email: ' + esc_(r.email) + '<br>Richiesta: ' + esc_(r.richiesta) + '</p>' +
    (r.messaggio ? '<p>Messaggio:<br>' + esc_(r.messaggio).replace(/\n/g, '<br>') + '</p>' : '') +
    azioni +
    '<p style="color:#888;font-size:12px">Registro delle richieste: <a href="' + esc_(foglioUrl) + '">apri il Foglio</a></p>';

  MailApp.sendEmail({
    to: CONFIG.EMAIL_NOTIFICHE,
    subject: 'Richiesta dal sito: ' + r.richiesta + ' – ' + chi,
    htmlBody: html,
    name: 'Sito nicolaagresti.it',
    replyTo: r.email
  });
}

function cosaInvio_(r) {
  return [r.vuoleCv ? 'il CV' : '', r.vuoleTel ? 'il numero di telefono' : ''].filter(String).join(' e ');
}

function trovaRichiesta_(id) {
  const dati = foglio_().getDataRange().getValues();
  for (let i = 1; i < dati.length; i++) {
    const row = dati[i];
    if (String(row[COL.ID - 1]) === String(id)) {
      const richiesta = String(row[COL.RICHIESTA - 1]);
      return {
        riga: i + 1,
        id: String(row[COL.ID - 1]),
        nome: testoCella_(row[COL.NOME - 1]),
        email: testoCella_(row[COL.EMAIL - 1]),
        azienda: testoCella_(row[COL.AZIENDA - 1]),
        messaggio: testoCella_(row[COL.MESSAGGIO - 1]),
        richiesta: richiesta,
        vuoleCv: richiesta.indexOf('CV') !== -1,
        vuoleTel: richiesta.indexOf('Telefono') !== -1,
        stato: String(row[COL.STATO - 1])
      };
    }
  }
  return null;
}

function aggiornaStato_(id, stato) {
  conLock_(() => {
    const r = trovaRichiesta_(id);
    if (!r) return;
    const sh = foglio_();
    sh.getRange(r.riga, COL.STATO).setValue(stato);
    sh.getRange(r.riga, COL.GESTITA).setValue(new Date());
  });
}

function linkAzione_(azione, id) {
  return ScriptApp.getService().getUrl() + '?azione=' + azione + '&id=' + encodeURIComponent(id) +
    '&firma=' + encodeURIComponent(firma_(id));
}

function firma_(id) {
  const segreto = PropertiesService.getScriptProperties().getProperty('SEGRETO');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(id), segreto));
}

function firmaValida_(id, firma) {
  return typeof firma === 'string' && firma.length > 0 && firma === firma_(id);
}

function foglio_() {
  return SpreadsheetApp.openById(idFoglio_()).getSheetByName(CONFIG.NOME_FOGLIO);
}

function idFoglio_() {
  const id = PropertiesService.getScriptProperties().getProperty('ID_FOGLIO');
  if (!id) throw new Error('Esegui prima la funzione setup().');
  return id;
}

function conLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function modalita_() {
  return CONFIG.INVIO_AUTOMATICO ? 'auto' : 'manuale';
}

function pulisci_(v, max) {
  return String(v || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

/** Evita che un testo che inizia con = + - @ venga interpretato come formula nel Foglio. */
function cella_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function testoCella_(v) {
  return String(v || '');
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function pagina_(titolo, corpo) {
  const html = '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8">' +
    '<style>body{font-family:system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;color:#222;line-height:1.5}' +
    'h1{font-size:1.4rem}.btn{display:inline-block;background:#6c3fd1;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}</style>' +
    '</head><body><h1>' + esc_(titolo) + '</h1>' + corpo + '</body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(titolo).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
