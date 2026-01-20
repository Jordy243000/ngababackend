const pool = require('../config/database');

// Middleware de journalisation des actions
exports.logAction = async (req, res, next) => {
  // Sauvegarder la fonction res.json originale
  const originalJson = res.json.bind(res);
  
  // Intercepter res.json pour logger après la réponse
  res.json = function(data) {
    // Logger l'action si c'est une opération importante
    if (req.method !== 'GET' && res.statusCode < 400) {
      const userId = req.user?.id || req.agent?.id || null;
      const userType = req.user ? 'utilisateur' : (req.agent ? 'agent' : null);
      
      const action = getActionType(req.method, req.route?.path);
      const table = getTableName(req.route?.path);
      
      // Log asynchrone (ne bloque pas la réponse)
      logToDatabase({
        utilisateur_id: userId,
        type_utilisateur: userType,
        action: action,
        table_affectee: table,
        enregistrement_id: data.data?.id || null,
        details: JSON.stringify({
          method: req.method,
          path: req.path,
          body: sanitizeBody(req.body)
        }),
        adresse_ip: req.ip || req.connection.remoteAddress,
        user_agent: req.headers['user-agent']
      }).catch(err => console.error('Erreur de journalisation:', err));
    }
    
    return originalJson(data);
  };
  
  next();
};

async function logToDatabase(logData) {
  try {
    await pool.execute(
      `INSERT INTO logs_audit 
       (utilisateur_id, type_utilisateur, action, table_affectee, enregistrement_id, details, adresse_ip, user_agent) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        logData.utilisateur_id,
        logData.type_utilisateur,
        logData.action,
        logData.table_affectee,
        logData.enregistrement_id,
        logData.details,
        logData.adresse_ip,
        logData.user_agent
      ]
    );
  } catch (error) {
    console.error('Erreur lors de l\'enregistrement du log:', error);
  }
}

function getActionType(method, path) {
  if (method === 'POST') return 'CREATE';
  if (method === 'PUT' || method === 'PATCH') return 'UPDATE';
  if (method === 'DELETE') return 'DELETE';
  if (path?.includes('payment') || path?.includes('paiement')) return 'PAYMENT';
  if (path?.includes('login') || path?.includes('auth')) return 'LOGIN';
  return method;
}

function getTableName(path) {
  if (!path) return 'unknown';
  if (path.includes('parcelles')) return 'parcelles';
  if (path.includes('paiements')) return 'paiements';
  if (path.includes('agents')) return 'agents';
  if (path.includes('utilisateurs')) return 'utilisateurs';
  return 'unknown';
}

function sanitizeBody(body) {
  if (!body) return null;
  const sanitized = { ...body };
  // Ne pas logger les mots de passe
  if (sanitized.mot_de_passe) sanitized.mot_de_passe = '***';
  if (sanitized.password) sanitized.password = '***';
  return sanitized;
}
