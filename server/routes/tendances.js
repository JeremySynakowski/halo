'use strict';
// Routeur « tendances » : l'évolution de l'équipe sprint après sprint (onglet Historique → Tendances).
// Les gestionnaires sont appelés avec `this` = l'App (voir docs/structure-api.md).

const TEN = require('../tendances');

function tendances({ query }) {
  const { t } = this.ctx();
  const n = Number(query.get('limit'));
  return TEN.trends(t, Number.isInteger(n) && n > 0 ? Math.min(n, 30) : 10);
}

module.exports = { routes: [
  ['GET', '/api/tendances', tendances],
] };
