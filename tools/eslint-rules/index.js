'use strict';

/** Plugin ESLint local du projet (préfixe `boutique/`). */
module.exports = {
  rules: {
    'require-boutique-id-filter': require('./require-boutique-id-filter'),
  },
};
