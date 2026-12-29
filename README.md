# Diario delle scosse

Diario per telefono con cui segnare scosse di dolore: ora, attività, fattori scatenanti, numero, intensità. Funziona senza rete. Chi scrive può mandare un link di sola lettura a una persona di fiducia, che vede calendario e grafici e crea il PDF per il medico.

È un sito statico: `index.html` è la pagina iniziale, non serve compilare nulla.

## Dati

- Le voci si salvano sul telefono di chi scrive. In questo repository non ci sono dati.
- Se in `config.js` c'è l'ID di un progetto Firebase, le voci vengono anche copiate su Firestore, cifrate sul telefono (AES-GCM a 256 bit). La chiave sta solo nel link condiviso, dopo il `#`, e non arriva mai al server.
- Il link di lettura e quello di scrittura contengono la stessa chiave: la sola lettura è una scelta dell'app, non un blocco del server.

## Collegare l'archivio online

1. Su console.firebase.google.com crea un progetto (Google Analytics non serve).
2. Crea un database Firestore, edizione Standard, in una località europea, in modalità produzione.
3. In Regole incolla il contenuto di `firestore.rules` e pubblica.
4. Scrivi l'ID del progetto in `config.js`.

## Prove

- `npm test` controlla calcoli, date, CSV e cifratura.
- `node test/e2e.mjs` simula i telefoni di chi scrive e di chi legge: servono Playwright e l'emulatore di Firestore su `127.0.0.1:8085` avviato con `firestore.rules`.

Dopo una modifica ai file, aumenta il numero di versione in `sw.js`, altrimenti i telefoni continuano a usare la copia salvata.

Carattere Atkinson Hyperlegible Next e libreria jsPDF: licenze in `atkinson-LICENSE.txt` e `vendor/jspdf-LICENSE.txt`.
