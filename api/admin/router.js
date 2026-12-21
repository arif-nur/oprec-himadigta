const { sendJson } = require('../../lib/db');

const HANDLERS = {
  activity: require('../../lib/admin-handlers/activity'),
  announcement: require('../../lib/admin-handlers/announcement'),
  'applicant-cv': require('../../lib/admin-handlers/applicant-cv'),
  'export-xlsx': require('../../lib/admin-handlers/export-xlsx'),
  'interview-info': require('../../lib/admin-handlers/interview-info'),
  interviews: require('../../lib/admin-handlers/interviews'),
  'registration-settings': require('../../lib/admin-handlers/registration-settings'),
  scores: require('../../lib/admin-handlers/scores'),
  selection: require('../../lib/admin-handlers/selection'),
  stats: require('../../lib/admin-handlers/stats'),
  users: require('../../lib/admin-handlers/users')
};

function resolveRoute(req) {
  const queryRoute = typeof req.query?.route === 'string' ? req.query.route.trim() : '';
  if (queryRoute) return queryRoute;

  const pathname = String(req.url || '').split('?')[0];
  const match = pathname.match(/^\/api\/admin\/([a-z0-9-]+)\/?$/i);
  return match ? match[1] : '';
}

module.exports = async function adminRouter(req, res) {
  const route = resolveRoute(req);
  const handler = Object.prototype.hasOwnProperty.call(HANDLERS, route) ? HANDLERS[route] : null;
  if (!handler) {
    return sendJson(res, 404, { error: 'Endpoint admin tidak ditemukan.' });
  }
  return handler(req, res);
};
