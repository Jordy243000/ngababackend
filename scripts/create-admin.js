const bcrypt = require('bcryptjs');
const pool = require('../config/database');
require('dotenv').config();

async function createAdmin() {
  try {
    const email = process.argv[2] || 'admin@ngaba.cd';
    const password = process.argv[3] || 'Admin123!';
    const nom = process.argv[4] || 'Admin';
    const prenom = process.argv[5] || 'Système';

    console.log('🔐 Création/Mise à jour du compte admin...');
    console.log(`   Email: ${email}`);
    console.log(`   Nom: ${nom} ${prenom}`);
    console.log(`   Mot de passe: ${password}`);
    console.log('');

    // Hasher le mot de passe
    const hashedPassword = await bcrypt.hash(password, 10);
    console.log('✅ Mot de passe hashé');

    // Vérifier si l'admin existe
    const [existing] = await pool.execute(
      'SELECT id FROM utilisateurs WHERE email = ?',
      [email]
    );

    if (existing.length > 0) {
      // Mettre à jour l'admin existant
      await pool.execute(
        'UPDATE utilisateurs SET mot_de_passe = ?, nom = ?, prenom = ?, role = ?, statut = ? WHERE email = ?',
        [hashedPassword, nom, prenom, 'ADMIN', 'actif', email]
      );
      console.log('✅ Compte admin mis à jour avec succès!');
    } else {
      // Créer un nouvel admin
      await pool.execute(
        'INSERT INTO utilisateurs (nom, prenom, email, mot_de_passe, role, statut) VALUES (?, ?, ?, ?, ?, ?)',
        [nom, prenom, email, hashedPassword, 'ADMIN', 'actif']
      );
      console.log('✅ Compte admin créé avec succès!');
    }

    console.log('');
    console.log('📋 Informations de connexion:');
    console.log(`   Email: ${email}`);
    console.log(`   Mot de passe: ${password}`);
    console.log('');
    console.log('🔗 URL de connexion: http://localhost:5173/login');
    console.log('');

    process.exit(0);
  } catch (error) {
    console.error('❌ Erreur:', error.message);
    process.exit(1);
  }
}

createAdmin();
