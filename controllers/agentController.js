const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const { validationResult } = require('express-validator');

// Créer un nouvel agent
exports.createAgent = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Erreurs de validation',
        errors: errors.array()
      });
    }

    const {
      nom,
      prenom,
      email,
      telephone,
      matricule,
      mot_de_passe
    } = req.body;

    // Vérifier que le matricule est unique
    const [existingMatricule] = await pool.execute(
      'SELECT id FROM agents WHERE matricule = ?',
      [matricule]
    );

    if (existingMatricule.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Ce matricule existe déjà'
      });
    }

    // Vérifier que l'email est unique
    const [existingEmail] = await pool.execute(
      'SELECT id FROM agents WHERE email = ?',
      [email]
    );

    if (existingEmail.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cet email existe déjà'
      });
    }

    // Hasher le mot de passe
    const hashedPassword = await bcrypt.hash(mot_de_passe, 10);

    // Insérer l'agent
    const [result] = await pool.execute(
      `INSERT INTO agents (nom, prenom, email, telephone, matricule, mot_de_passe, statut)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [nom, prenom, email, telephone, matricule, hashedPassword, 'actif']
    );

    // Récupérer l'agent créé (sans le mot de passe)
    const [agents] = await pool.execute(
      'SELECT id, nom, prenom, email, telephone, matricule, statut, date_creation FROM agents WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      success: true,
      message: 'Agent créé avec succès',
      data: agents[0]
    });
  } catch (error) {
    console.error('Erreur lors de la création de l\'agent:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la création de l\'agent',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Récupérer tous les agents
exports.getAllAgents = async (req, res) => {
  try {
    const { search, statut, page = 1, limit = 50 } = req.query;

    let query = `
      SELECT 
        a.id, a.nom, a.prenom, a.email, a.telephone, a.matricule, 
        a.statut, a.date_creation, a.date_modification
      FROM agents a
    `;

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push('(a.nom LIKE ? OR a.prenom LIKE ? OR a.matricule LIKE ? OR a.email LIKE ?)');
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm, searchTerm);
    }

    if (statut) {
      conditions.push('a.statut = ?');
      params.push(statut);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY a.date_creation DESC';

    // Compter le total AVANT la pagination (avec les mêmes conditions)
    let countQuery = 'SELECT COUNT(*) as total FROM agents a';
    const countParams = [];
    if (conditions.length > 0) {
      countQuery += ' WHERE ' + conditions.join(' AND ');
      // Copier les paramètres de recherche (sans LIMIT/OFFSET qui n'existent pas encore)
      countParams.push(...params);
    }
    const [countResult] = countParams.length > 0 
      ? await pool.execute(countQuery, countParams)
      : await pool.execute(countQuery);
    const total = countResult[0]?.total || 0;

    // Pagination - convertir en nombres entiers et intégrer directement dans la requête
    // MySQL2 peut avoir des problèmes avec LIMIT/OFFSET en paramètres préparés
    const limitInt = parseInt(limit, 10) || 50;
    const pageInt = parseInt(page, 10) || 1;
    const offset = Math.max(0, (pageInt - 1) * limitInt);
    
    // Intégrer LIMIT et OFFSET directement dans la requête (sûr car valeurs numériques contrôlées)
    query += ` LIMIT ${limitInt} OFFSET ${offset}`;

    // Récupérer les agents avec pagination (sans LIMIT/OFFSET dans les paramètres)
    const [agentsRaw] = await pool.execute(query, params);

    // Récupérer les statistiques pour chaque agent
    const agents = agentsRaw.length > 0 ? await Promise.all(agentsRaw.map(async (agent) => {
      try {
        const [stats] = await pool.execute(
          `SELECT 
            COUNT(DISTINCT p.id) as nombre_parcelles,
            COUNT(DISTINCT pa.id) as nombre_paiements,
            COALESCE(SUM(pa.montant), 0) as montant_total_collecte
           FROM agents a
           LEFT JOIN parcelles p ON a.id = p.agent_id
           LEFT JOIN paiements pa ON a.id = pa.agent_id
           WHERE a.id = ?`,
          [agent.id]
        );

        return {
          ...agent,
          nombre_parcelles: parseInt(stats[0]?.nombre_parcelles || 0),
          nombre_paiements: parseInt(stats[0]?.nombre_paiements || 0),
          montant_total_collecte: parseFloat(stats[0]?.montant_total_collecte || 0)
        };
      } catch (err) {
        console.error(`Erreur stats pour agent ${agent.id}:`, err);
        return {
          ...agent,
          nombre_parcelles: 0,
          nombre_paiements: 0,
          montant_total_collecte: 0
        };
      }
    })) : [];

    console.log(`✅ ${agents.length} agents récupérés, total: ${total}`);
    
    res.json({
      success: true,
      data: agents,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('❌ Erreur lors de la récupération des agents:', error);
    console.error('Stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des agents',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Récupérer un agent par ID
exports.getAgentById = async (req, res) => {
  try {
    const { id } = req.params;

    const [agents] = await pool.execute(
      'SELECT id, nom, prenom, email, telephone, matricule, statut, date_creation, date_modification FROM agents WHERE id = ?',
      [id]
    );

    if (agents.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Agent non trouvé'
      });
    }

    // Statistiques de l'agent
    const [stats] = await pool.execute(
      `SELECT 
        COUNT(DISTINCT p.id) as nombre_parcelles,
        COUNT(DISTINCT pa.id) as nombre_paiements,
        COALESCE(SUM(pa.montant), 0) as montant_total_collecte,
        MIN(pa.date_paiement) as premier_paiement,
        MAX(pa.date_paiement) as dernier_paiement
       FROM agents a
       LEFT JOIN parcelles p ON a.id = p.agent_id
       LEFT JOIN paiements pa ON a.id = pa.agent_id
       WHERE a.id = ?`,
      [id]
    );

    // Parcelles enregistrées par l'agent
    const [parcelles] = await pool.execute(
      'SELECT id, code_parcelle, nom_proprietaire, adresse, date_creation FROM parcelles WHERE agent_id = ? ORDER BY date_creation DESC LIMIT 10',
      [id]
    );

    // Paiements effectués par l'agent
    const [paiements] = await pool.execute(
      `SELECT pa.*, p.code_parcelle, p.nom_proprietaire
       FROM paiements pa
       JOIN parcelles p ON pa.parcelle_id = p.id
       WHERE pa.agent_id = ?
       ORDER BY pa.date_paiement DESC
       LIMIT 20`,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...agents[0],
        statistiques: {
          nombre_parcelles: stats[0].nombre_parcelles || 0,
          nombre_paiements: stats[0].nombre_paiements || 0,
          montant_total_collecte: parseFloat(stats[0].montant_total_collecte || 0),
          premier_paiement: stats[0].premier_paiement,
          dernier_paiement: stats[0].dernier_paiement
        },
        parcelles_recentes: parcelles,
        paiements_recents: paiements
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération de l\'agent:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération de l\'agent',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Mettre à jour un agent
exports.updateAgent = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Ne pas permettre la modification de certains champs
    delete updates.mot_de_passe; // Géré séparément
    delete updates.date_creation;
    delete updates.matricule; // Le matricule ne doit pas être modifié

    const allowedFields = ['nom', 'prenom', 'email', 'telephone', 'statut'];
    const fieldsToUpdate = [];
    const values = [];

    for (const field of allowedFields) {
      if (updates[field] !== undefined) {
        fieldsToUpdate.push(`${field} = ?`);
        values.push(updates[field]);
      }
    }

    if (fieldsToUpdate.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Aucun champ à mettre à jour'
      });
    }

    values.push(id);

    await pool.execute(
      `UPDATE agents SET ${fieldsToUpdate.join(', ')} WHERE id = ?`,
      values
    );

    // Récupérer l'agent mis à jour
    const [updated] = await pool.execute(
      'SELECT id, nom, prenom, email, telephone, matricule, statut, date_creation, date_modification FROM agents WHERE id = ?',
      [id]
    );

    res.json({
      success: true,
      message: 'Agent mis à jour avec succès',
      data: updated[0]
    });
  } catch (error) {
    console.error('Erreur lors de la mise à jour de l\'agent:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la mise à jour de l\'agent',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Changer le mot de passe d'un agent
exports.changePassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { nouveau_mot_de_passe } = req.body;

    if (!nouveau_mot_de_passe || nouveau_mot_de_passe.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Le mot de passe doit contenir au moins 6 caractères'
      });
    }

    // Hasher le nouveau mot de passe
    const hashedPassword = await bcrypt.hash(nouveau_mot_de_passe, 10);

    await pool.execute(
      'UPDATE agents SET mot_de_passe = ? WHERE id = ?',
      [hashedPassword, id]
    );

    res.json({
      success: true,
      message: 'Mot de passe modifié avec succès'
    });
  } catch (error) {
    console.error('Erreur lors du changement de mot de passe:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors du changement de mot de passe',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Désactiver/Activer un agent
exports.toggleAgentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { statut } = req.body;

    if (!['actif', 'inactif'].includes(statut)) {
      return res.status(400).json({
        success: false,
        message: 'Statut invalide. Doit être "actif" ou "inactif"'
      });
    }

    await pool.execute(
      'UPDATE agents SET statut = ? WHERE id = ?',
      [statut, id]
    );

    res.json({
      success: true,
      message: `Agent ${statut === 'actif' ? 'activé' : 'désactivé'} avec succès`
    });
  } catch (error) {
    console.error('Erreur lors du changement de statut:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors du changement de statut',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};
