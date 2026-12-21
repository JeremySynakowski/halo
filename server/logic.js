'use strict';
// Règles métier : journée, sprint affiché, synchronisation Jira, météo d'équipe et photo du jour.
// Façade : les règles vivent par sujet dans server/logic/ (base, temps, sprint, epics, flux, objectifs, photo) ;
// le reste du serveur continue d'importer `require('./logic')`.

module.exports = {
  ...require('./logic/base'),
  ...require('./logic/temps'),
  ...require('./logic/sprint'),
  ...require('./logic/epics'),
  ...require('./logic/flux'),
  ...require('./logic/objectifs'),
  ...require('./logic/photo'),
  ...require('./logic/etiquettes'),
};
