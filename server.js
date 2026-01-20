const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

// Charger les variables d'environnement
dotenv.config();

// Importer les routes
const authRoutes = require('./routes/authRoutes');
const parcelleRoutes = require('./routes/parcelleRoutes');
const paiementRoutes = require('./routes/paiementRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const agentRoutes = require('./routes/agentRoutes');

// Importer le middleware d'audit
const { logAction } = require('./middleware/audit');

// Créer l'application Express
const app = express();

// Configuration CORS - Autoriser toutes les origines localhost pour le développement
const corsOptions = {
  origin: function (origin, callback) {
    // Autoriser les requêtes sans origine (mobile apps, Postman, etc.)
    if (!origin) {
      return callback(null, true);
    }
    
    // Autoriser toutes les origines localhost (développement)
    if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
      return callback(null, true);
    }
    
    // Autoriser les origines spécifiées dans les variables d'environnement
    const allowedOrigins = process.env.CORS_ORIGIN?.split(',') || [];
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    
    // Par défaut, autoriser en développement
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    
    callback(new Error('Non autorisé par CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  preflightContinue: false,
  optionsSuccessStatus: 204
};

app.use(cors(corsOptions));

// Middleware pour parser JSON
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Middleware de journalisation (pour les routes non-GET)
app.use(logAction);

// Routes de santé
app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API NGABA est opérationnelle',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Routes de l'API
app.use('/api/auth', authRoutes);
app.use('/api/parcelles', parcelleRoutes);
app.use('/api/paiements', paiementRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/agents', agentRoutes);

// Route 404
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route non trouvée'
  });
});

// Middleware de gestion des erreurs
app.use((err, req, res, next) => {
  console.error('Erreur:', err);
  
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Erreur serveur interne',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Fonction pour trouver et libérer un port
const findAvailablePort = async (startPort) => {
  const net = require('net');
  
  const isPortAvailable = (port) => {
    return new Promise((resolve) => {
      const server = net.createServer();
      server.listen(port, () => {
        server.once('close', () => resolve(true));
        server.close();
      });
      server.on('error', () => resolve(false));
    });
  };

  // Essayer le port demandé d'abord
  if (await isPortAvailable(startPort)) {
    return startPort;
  }

  // Si occupé, essayer les ports suivants
  console.log(`⚠️  Port ${startPort} occupé, recherche d'un port disponible...`);
  for (let port = startPort + 1; port <= startPort + 100; port++) {
    if (await isPortAvailable(port)) {
      console.log(`✅ Port ${port} disponible`);
      return port;
    }
  }
  
  throw new Error('Aucun port disponible trouvé');
};

// Port du serveur - Démarrer avec gestion automatique du port
const startServer = async () => {
  const requestedPort = parseInt(process.env.PORT) || 4000;
  
  try {
    const PORT = await findAvailablePort(requestedPort);
    
    if (PORT !== requestedPort) {
      console.log(`⚠️  Port ${requestedPort} occupé, utilisation du port ${PORT}`);
    }

    const server = app.listen(PORT, () => {
      console.log(`🚀 Serveur API NGABA démarré sur le port ${PORT}`);
      console.log(`📍 Environnement: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 URL: http://localhost:${PORT}`);
      console.log(`📊 Health Check: http://localhost:${PORT}/health`);
    });

    // Gestion des erreurs serveur
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.log(`⚠️  Port ${PORT} maintenant occupé, recherche d'un autre port...`);
        // Redémarrer avec un autre port après un court délai
        setTimeout(() => {
          startServer();
        }, 2000);
      } else {
        console.error('❌ Erreur serveur:', error);
        process.exit(1);
      }
    });

    // Gestion de l'arrêt propre
    process.on('SIGTERM', () => {
      console.log('🛑 Arrêt du serveur...');
      server.close(() => {
        console.log('✅ Serveur arrêté proprement');
        process.exit(0);
      });
    });

    process.on('SIGINT', () => {
      console.log('\n🛑 Arrêt du serveur...');
      server.close(() => {
        console.log('✅ Serveur arrêté proprement');
        process.exit(0);
      });
    });

  } catch (error) {
    console.error('❌ Erreur lors du démarrage du serveur:', error.message);
    process.exit(1);
  }
};

// Démarrer le serveur
startServer();
