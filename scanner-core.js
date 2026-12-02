/* Logique de contrôle d'accès — pure, sans dépendance au navigateur (testable sous Node). */
(function (exporter) {
  'use strict';

  function indexer(billets) {
    const parQr = {}, parId = {};
    let valides = 0;
    (billets || []).forEach(r => {
      const b = {
        id: r[0], qr: r[1], cat: r[2], rang: r[3], nom: r[4], tel4: r[5], statut: r[6],
        entree: r[7] || '', posteEntree: r[8] || '', coupe: r[9] || '', posteBar: r[10] || '', resa: r[11] || ''
      };
      parQr[b.qr] = b; parId[b.id] = b;
      if (b.statut === 'VALIDE') valides++;
    });
    return { parQr, parId, valides };
  }

  /** Rejoue les scans locaux pas encore synchronisés sur l'état reçu du serveur. */
  function appliquerFile(etat, file) {
    (file || []).forEach(ev => {
      const b = etat.parId[ev.billet];
      if (!b) return;
      if (ev.action === 'ENTREE' && !b.entree) { b.entree = ev.ts; b.posteEntree = ev.poste; }
      if (ev.action === 'COUPE' && !b.coupe) { b.coupe = ev.ts; b.posteBar = ev.poste; }
    });
    return etat;
  }

  function extrairePayload(texte) {
    let t = String(texte || '').trim();
    const m = t.match(/[?&]t=([^&#]+)/);
    if (m) { try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; } }
    return t;
  }

  function heure(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '?';
    return String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0');
  }

  const FORMAT = /^[A-Z]{2,4}-[A-Z0-9]{4}-[AEBJ]\d{1,2}\.[0-9a-f]{16}$/;

  function evaluer(etat, texte, mode, poste, maintenant) {
    const payload = extrairePayload(texte);
    const b = etat.parQr[payload];
    if (!b) {
      return {
        verdict: 'REFUS', titre: 'BILLET INCONNU',
        detail: FORMAT.test(payload)
          ? 'Format correct mais absent de la liste : synchronisez puis réessayez, ou utilisez la recherche manuelle.'
          : 'Ce QR code n’est pas un billet de l’événement.'
      };
    }
    return evaluerBillet(b, mode, poste, maintenant);
  }

  function evaluerBillet(b, mode, poste, maintenant) {
    const base = { id: b.id, cat: b.cat, nom: b.nom, rang: b.rang, resa: b.resa };
    const ts = (maintenant || new Date()).toISOString();
    if (b.statut !== 'VALIDE') {
      return Object.assign(base, { verdict: 'REFUS', titre: 'BILLET ANNULÉ', detail: 'Réservation annulée : orienter vers l’organisateur.' });
    }
    if (mode === 'BAR') {
      if (b.cat !== 'ADULTE') return Object.assign(base, { verdict: 'REFUS', titre: 'PAS DE COUPE OFFERTE', detail: 'Billet ' + b.cat + ' : la coupe offerte est réservée aux adultes.' });
      if (b.coupe) return Object.assign(base, { verdict: 'REFUS', titre: 'COUPE DÉJÀ SERVIE', detail: 'Servie à ' + heure(b.coupe) + (b.posteBar ? ' · ' + b.posteBar : '') });
      return Object.assign(base, {
        verdict: 'OK', titre: '1 COUPE OFFERTE',
        detail: b.entree ? '' : 'Attention : entrée non enregistrée pour ce billet.',
        evenement: { action: 'COUPE', billet: b.id, ts, poste }
      });
    }
    if (b.entree) return Object.assign(base, { verdict: 'DEJA', titre: 'DÉJÀ ENTRÉ', detail: 'Entrée enregistrée à ' + heure(b.entree) + (b.posteEntree ? ' · ' + b.posteEntree : '') });
    return Object.assign(base, { verdict: 'OK', titre: 'ENTRÉE VALIDÉE', detail: '', evenement: { action: 'ENTREE', billet: b.id, ts, poste } });
  }

  let compteur = 0;
  function enregistrer(etat, file, ev) {
    const e = Object.assign({ id: Date.now().toString(36) + '-' + (compteur++).toString(36) + '-' + Math.random().toString(36).slice(2, 7) }, ev);
    file.push(e);
    appliquerFile(etat, [e]);
    return e;
  }

  function normaliser(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  function rechercher(etat, q, limite) {
    const n = normaliser(q);
    if (n.length < 2) return [];
    const majus = String(q).trim().toUpperCase();
    const res = [];
    Object.keys(etat.parId).forEach(id => {
      const b = etat.parId[id];
      if (normaliser(b.nom).indexOf(n) >= 0 || id.indexOf(majus) === 0 || String(b.resa).indexOf(majus) >= 0 || (/^\d{4}$/.test(n) && b.tel4 === n)) res.push(b);
    });
    res.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.id.localeCompare(b.id));
    return res.slice(0, limite || 40);
  }

  function statistiques(etat) {
    let entrees = 0, coupes = 0;
    Object.keys(etat.parId).forEach(id => {
      const b = etat.parId[id];
      if (b.statut !== 'VALIDE') return;
      if (b.entree) entrees++;
      if (b.coupe) coupes++;
    });
    return { entrees, coupes, valides: etat.valides };
  }

  Object.assign(exporter, { indexer, appliquerFile, extrairePayload, evaluer, evaluerBillet, enregistrer, rechercher, statistiques, heure, FORMAT });
})(typeof module !== 'undefined' && module.exports ? module.exports : (window.ScanCore = {}));
