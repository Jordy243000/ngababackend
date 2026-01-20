const jwt = require('jsonwebtoken');

// Middleware d'authentification pour les utilisateurs admin
exports.authenticateUser = (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1]; // Format: "Bearer TOKEN"
    
    if (!token) {
      return res.status(401).json({ 
        success: false, 
        message: 'Token d\'authentification manquant' 
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ 
      success: false, 
      message: 'Token invalide ou expiré' 
    });
  }
};

// Middleware de vérification des rôles
exports.authorizeRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ 
        success: false, 
        message: 'Authentification requise' 
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        success: false, 
        message: 'Accès refusé. Rôle insuffisant.' 
      });
    }

    next();
  };
};

// Middleware d'authentification pour les agents (mobile)
exports.authenticateAgent = (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({ 
        success: false, 
        message: 'Token d\'authentification manquant' 
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    if (decoded.type !== 'agent') {
      return res.status(403).json({ 
        success: false, 
        message: 'Accès réservé aux agents' 
      });
    }

    // S'assurer que req.agent contient l'id
    req.agent = {
      id: decoded.id,
      matricule: decoded.matricule,
      email: decoded.email,
      type: decoded.type
    };
    
    console.log('🔐 Agent authentifié:', req.agent);
    next();
  } catch (error) {
    return res.status(401).json({ 
      success: false, 
      message: 'Token invalide ou expiré' 
    });
  }
};
