const mysql = require('mysql2/promise');
require('dotenv').config();

async function addGPSColumns() {
  let connection;
  try {
    // Créer une connexion à MySQL
    connection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'ngaba_db',
      charset: 'utf8mb4'
    });

    console.log('✅ Connexion à MySQL établie');

    // Vérifier si les colonnes existent déjà
    const [columns] = await connection.execute(`
      SELECT COLUMN_NAME 
      FROM INFORMATION_SCHEMA.COLUMNS 
      WHERE TABLE_SCHEMA = ? 
      AND TABLE_NAME = 'parcelles' 
      AND COLUMN_NAME IN ('latitude', 'longitude')
    `, [process.env.DB_NAME || 'ngaba_db']);

    if (columns.length === 2) {
      console.log('✅ Les colonnes latitude et longitude existent déjà');
      return;
    }

    // Ajouter les colonnes si elles n'existent pas
    console.log('📝 Ajout des colonnes latitude et longitude...');
    
    await connection.execute(`
      ALTER TABLE parcelles 
      ADD COLUMN latitude DECIMAL(10, 8) NULL COMMENT 'Latitude GPS de la parcelle',
      ADD COLUMN longitude DECIMAL(11, 8) NULL COMMENT 'Longitude GPS de la parcelle'
    `);

    console.log('✅ Colonnes latitude et longitude ajoutées avec succès');

    // Ajouter l'index
    try {
      await connection.execute(`
        ALTER TABLE parcelles 
        ADD INDEX idx_coordinates (latitude, longitude)
      `);
      console.log('✅ Index sur les coordonnées ajouté avec succès');
    } catch (error) {
      if (error.code === 'ER_DUP_KEYNAME') {
        console.log('ℹ️  L\'index existe déjà');
      } else {
        throw error;
      }
    }

    console.log('✅ Script terminé avec succès');

  } catch (error) {
    if (error.code === 'ER_DUP_FIELDNAME') {
      console.log('ℹ️  Les colonnes existent déjà');
    } else {
      console.error('❌ Erreur:', error.message);
      process.exit(1);
    }
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

addGPSColumns();
