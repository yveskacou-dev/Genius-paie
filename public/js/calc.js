/*
 * Calcul d'un bulletin de paie (Côte d'Ivoire) — partagé entre le navigateur et le serveur.
 * Le serveur recalcule chaque bulletin émis avec ce même module : les totaux enregistrés
 * (CNPS, impôts, brut, net) ne dépendent donc jamais de ce que le navigateur envoie.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PaieCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_PARAMS = {
    p_plaf_ret: 3375000, p_plaf_pf: 75000, p_plaf_at: 75000,
    p_ret_s: 6.3, p_ret_p: 7.7, p_pf: 5, p_mat: 0.75, p_at: 2,
    p_cmu_s: 500, p_cmu_p: 500
  };
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const rnd = Math.round;

  /**
   * d = { type:'salarie'|'stagiaire', p:{fiche}, lists:{comp,ind,stg,imp}, m:{mois}, co:{params} }
   */
  function compute(d) {
    const P = Object.assign({}, DEFAULT_PARAMS, (d.co && d.co.params) || {});
    const pn = k => num(P[k]);
    const p = d.p || {}, m = d.m || {}, L = d.lists || {};
    const stg = d.type === 'stagiaire';
    const lines = arr => (arr || []).map(x => ({ l: String(x.l || ''), m: num(x.m), part: x.part === 'pat' ? 'pat' : 'sal' })).filter(x => x.m);
    const avance = num(m.avance), acompte = num(m.acompte), autre = num(m.autre_mt);
    const divers = avance + acompte + autre;
    const heures = m.heures === undefined || m.heures === '' ? 0 : num(m.heures);
    const r = {
      type: stg ? 'stagiaire' : 'salarie', avance, acompte, autre, autreLib: m.autre_lib || 'Autre retenue', divers,
      heures, jours: num(m.jours) || 0,
      comps: [], inds: [], stg: [], impsSal: [], impsPat: [], impSalT: 0, impPatT: 0,
      its: 0, retS: 0, retP: 0, pf: 0, mat: 0, at: 0, cmuS: 0, cmuP: 0, pers: 1,
      baseRet: 0, basePF: 0, baseAT: 0, base: 0, bi: 0, bt: 0, tot: 0, cgAnt: 0, cgPris: 0, cgSolde: null
    };
    if (!stg) {
      r.base = num(p.base);
      r.comps = lines(L.comp); r.inds = lines(L.ind);
      r.bi = r.base + r.comps.reduce((s, x) => s + x.m, 0);
      r.bt = r.bi + r.inds.reduce((s, x) => s + x.m, 0);
      // Cotisations CNPS : assiette = salaire brut total, plafonnée seulement si le brut la dépasse.
      // Règle 'assiette-bi' : bulletins émis avant ce changement (assiette = brut imposable),
      // conservée pour qu'un bulletin repris reste identique à celui qui a été imprimé.
      const assiette = d.regle === 'assiette-bi' ? r.bi : r.bt;
      r.regle = d.regle || 'assiette-bt';
      r.baseRet = Math.min(assiette, pn('p_plaf_ret'));
      r.basePF = Math.min(assiette, pn('p_plaf_pf'));
      r.baseAT = Math.min(assiette, pn('p_plaf_at'));
      r.pers = Math.max(1, Math.floor(num(p.cmu_pers) || 1));
      r.retS = rnd(r.baseRet * pn('p_ret_s') / 100);
      r.retP = rnd(r.baseRet * pn('p_ret_p') / 100);
      r.pf = rnd(r.basePF * pn('p_pf') / 100);
      r.mat = rnd(r.basePF * pn('p_mat') / 100);
      r.at = rnd(r.baseAT * pn('p_at') / 100);
      r.cmuS = pn('p_cmu_s') * r.pers;
      r.cmuP = pn('p_cmu_p') * r.pers;
      // Impôts : assiette = brut imposable, montants saisis manuellement
      r.its = rnd(num(m.its));
      const imps = lines(L.imp);
      r.impsSal = imps.filter(x => x.part === 'sal');
      r.impsPat = imps.filter(x => x.part === 'pat');
      r.impSalT = r.impsSal.reduce((s, x) => s + x.m, 0);
      r.impPatT = r.impsPat.reduce((s, x) => s + x.m, 0);
      r.cnpsSal = r.retS + r.cmuS;
      r.cnpsPat = r.retP + r.pf + r.mat + r.at + r.cmuP;
      r.impotsSal = r.its + r.impSalT;
      r.impotsPat = r.impPatT;
      r.totRet = r.cnpsSal + r.impotsSal + divers;
      r.totPat = r.cnpsPat + r.impotsPat;
      r.brut = r.bt;
      r.net = r.bt - r.totRet;
      r.cgAnt = num(m.cg_ant); r.cgPris = num(m.cg_pris);
      r.cgSolde = Math.round((r.cgAnt + 2.2 - r.cgPris) * 10) / 10;
    } else {
      r.stg = lines(L.stg);
      r.tot = r.stg.reduce((s, x) => s + x.m, 0);
      r.baseAT = Math.min(r.tot, pn('p_plaf_at'));
      r.at = rnd(r.baseAT * pn('p_at') / 100);
      r.cnpsSal = 0; r.cnpsPat = r.at; r.impotsSal = 0; r.impotsPat = 0;
      r.totRet = divers; r.totPat = r.at;
      r.brut = r.tot; r.bi = r.tot; r.bt = r.tot;
      r.net = r.tot - divers;
    }
    r.coutEmployeur = r.brut + r.totPat;
    r.params = P;
    return r;
  }

  return { compute, DEFAULT_PARAMS };
});
