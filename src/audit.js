'use strict';
const { db, now } = require('./db');

/** Enregistre une action dans le journal : qui, quoi, quand. */
function audit(req, action, { entity = null, entityId = null, summary = '', details = null, user = null } = {}) {
  const u = user || (req && req.user) || null;
  db.prepare(`INSERT INTO audit_log(at,user_id,user_name,action,entity,entity_id,summary,details,ip)
              VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(now(), u ? u.id : null, u ? u.name : null, action, entity, entityId == null ? null : String(entityId),
         summary || '', details ? JSON.stringify(details) : null, req ? (req.ip || null) : null);
}
module.exports = { audit };
