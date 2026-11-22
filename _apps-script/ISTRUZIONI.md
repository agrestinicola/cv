# Modulo "Contatti": configurazione di Google Apps Script

Il modulo del sito invia le richieste a uno script nel **tuo account Google personale**
(non quello aziendale). Lo script registra ogni richiesta in un Foglio Google, ti avvisa via email
e invia CV e/o numero di telefono, in automatico oppure dopo la tua approvazione.

Tempo necessario: circa 10 minuti, da fare una volta sola.

> I dati veri (email, telefono, ID del CV) vanno inseriti **solo nell'editor di Apps Script**.
> I file in questa cartella sono pubblici su GitHub e devono restare con i segnaposto.

## 1. Carica il CV su Google Drive

1. Carica `CV_Nicola_Agresti.pdf` su Google Drive. Lascia la condivisione su "Con restrizioni":
   lo script lo legge con il tuo account, non serve renderlo pubblico.
2. Tasto destro sul file → **Condividi → Copia link**. Il link è del tipo
   `https://drive.google.com/file/d/1AbC...XyZ/view`: la parte tra `/d/` e `/view` è l'**ID del file**.

## 2. Crea il Foglio e lo script

1. Crea un nuovo Foglio Google, per esempio "Richieste sito nicolaagresti.it".
2. Nel Foglio: **Estensioni → Apps Script**. Si apre l'editor; rinomina il progetto (es. "Contatti sito").
3. Clicca l'ingranaggio **Impostazioni progetto** e spunta
   **"Mostra il file manifest 'appsscript.json' nell'editor"**.
4. Torna all'**Editor** (icona `< >`):
   - apri `Codice.gs`, cancella tutto e incolla il contenuto di `Code.gs`;
   - apri `appsscript.json`, cancella tutto e incolla il contenuto di `appsscript.json`.
5. In `Codice.gs`, compila la sezione `CONFIG` in alto:
   - `EMAIL_NOTIFICHE`: dove vuoi ricevere gli avvisi;
   - `TELEFONO`: il numero da inviare a chi lo richiede;
   - `ID_FILE_CV`: l'ID copiato al punto 1;
   - `INVIO_AUTOMATICO`: lascia `false` per approvare tu ogni invio; `true` per inviare subito.
6. Salva (icona del dischetto o `Ctrl+S`).

## 3. Prima esecuzione e autorizzazioni

1. Nella barra in alto scegli la funzione **`setup`** e clicca **Esegui**.
2. Google chiede le autorizzazioni. Poiché lo script è tuo e non pubblicato su un marketplace,
   compare l'avviso "Google non ha verificato questa app": clicca **Avanzate → Vai a Contatti sito (non sicuro)**
   e poi **Consenti**. I permessi richiesti sono solo questi:
   - leggere e modificare i Fogli (per il registro delle richieste);
   - **leggere** i file di Drive (per allegare il CV; lo script non può modificarli);
   - inviare email a tuo nome;
   - creare il promemoria giornaliero che cancella le richieste più vecchie di 12 mesi.
3. Nel registro in basso deve comparire "Configurazione completata. CV trovato: …".
   Nel Foglio compare la scheda **Richieste** con le intestazioni.

## 4. Pubblica lo script come app web

1. In alto a destra: **Esegui il deployment → Nuovo deployment**.
2. Ingranaggio accanto a "Seleziona tipo" → **App web**.
3. Imposta:
   - Descrizione: `Modulo contatti`;
   - Esegui come: **Me**;
   - Chi ha accesso: **Chiunque**.
4. **Esegui il deployment** e copia l'**URL dell'app web** (finisce con `/exec`).
5. Aprendo l'URL nel browser deve comparire "Modulo contatti attivo".
6. Manda l'URL a Claude (o incollalo nell'attributo `action` del modulo in `index.html`).

## Come funziona dopo

- **Approvazione (`INVIO_AUTOMATICO: false`)**: ricevi un'email con il pulsante **"Invia il CV"**.
  Si apre una pagina di conferma: un secondo click invia l'email al richiedente e aggiorna il Foglio.
  Con **"Ignora"** la richiesta viene archiviata senza inviare nulla.
- **Invio automatico (`true`)**: il richiedente riceve subito CV e/o telefono; a te arriva solo l'avviso.
- **Solo messaggio**: rispondi all'email di avviso e scrivi direttamente al richiedente.
- Le email ai richiedenti partono dal tuo Gmail con nome "Nicola Agresti"; le risposte vanno a `EMAIL_RISPOSTA`.
- Limiti: una richiesta ogni 10 minuti per indirizzo, 20 all'ora in totale, 100 email al giorno (limite di Gmail).

## Modifiche successive

- **Aggiornare il CV**: su Drive, tasto destro sul file → **Gestisci versioni → Carica nuova versione**.
  L'ID non cambia e lo script userà subito il nuovo PDF.
- **Cambiare la configurazione o il codice**: salva, poi **Esegui il deployment → Gestisci deployment →
  matita → Versione: Nuova versione → Esegui il deployment**. Così l'URL resta lo stesso e il sito
  continua a funzionare. (Un "Nuovo deployment" creerebbe invece un URL diverso.)
