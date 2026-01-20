const mysql = require('mysql2/promise');
require('dotenv').config();

// Configuration de la connexion MySQL
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'ngaba_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: '+00:00'
});

// Test de la connexion
pool.getConnection()
  .then(connection => {
    console.log('✅ Connexion à MySQL établie avec succès');
    connection.release();
  })
  .catch(error => {
    console.error('❌ Erreur de connexion à MySQL:', error.message);
  });

module.exports = pool;
