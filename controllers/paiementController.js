const pool = require('../config/database');
const { validationResult } = require('express-validator');

// Enregistrer un paiement mensuel
exports.createPaiement = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Erreurs de validation',
        errors: errors.array()
      });
    }

    const { parcelle_id, mois_paye, montant } = req.body;
    const agent_id = req.agent?.id || req.body.agent_id;

    if (!agent_id) {
      return res.status(400).json({
        success: false,
        message: 'Agent ID requis'
      });
    }

    // Vérifier que la parcelle existe
    const [parcelles] = await pool.execute(
      'SELECT * FROM parcelles WHERE id = ?',
      [parcelle_id]
    );

    if (parcelles.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Parcelle non trouvée'
      });
    }

    // Vérifier qu'il n'y a pas déjà un paiement pour ce mois
    const [existingPaiement] = await pool.execute(
      'SELECT id FROM paiements WHERE parcelle_id = ? AND mois_paye = ?',
      [parcelle_id, mois_paye]
    );

    if (existingPaiement.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Un paiement existe déjà pour ce mois'
      });
    }

    // Générer le numéro de reçu unique
    const numero_recu = `REC-${Date.now()}-${parcelle_id}`;

    // Insérer le paiement
    const [result] = await pool.execute(
      `INSERT INTO paiements (parcelle_id, agent_id, mois_paye, montant, numero_recu)
       VALUES (?, ?, ?, ?, ?)`,
      [parcelle_id, agent_id, mois_paye, montant, numero_recu]
    );

    // Récupérer le paiement complet avec informations de la parcelle
    const [paiements] = await pool.execute(
      `SELECT pa.*, 
       p.code_parcelle, p.nom_proprietaire, p.adresse, p.localisation,
       a.nom as agent_nom, a.prenom as agent_prenom, a.matricule as agent_matricule
       FROM paiements pa
       JOIN parcelles p ON pa.parcelle_id = p.id
       JOIN agents a ON pa.agent_id = a.id
       WHERE pa.id = ?`,
      [result.insertId]
    );

    res.status(201).json({
      success: true,
      message: 'Paiement enregistré avec succès',
      data: paiements[0]
    });
  } catch (error) {
    console.error('Erreur lors de l\'enregistrement du paiement:', error);
    
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({
        success: false,
        message: 'Un paiement existe déjà pour ce mois (violation de contrainte unique)'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de l\'enregistrement du paiement'
    });
  }
};

// Récupérer tous les paiements avec filtres
exports.getAllPaiements = async (req, res) => {
  try {
    const {
      parcelle_id,
      agent_id,
      date_debut,
      date_fin,
      mois_paye,
      page = 1,
      limit = 50
    } = req.query;

    let query = `
      SELECT pa.*, 
       p.code_parcelle, p.nom_proprietaire,
       a.nom as agent_nom, a.prenom as agent_prenom, a.matricule as agent_matricule
       FROM paiements pa
       JOIN parcelles p ON pa.parcelle_id = p.id
       JOIN agents a ON pa.agent_id = a.id
    `;

    const conditions = [];
    const params = [];

    if (parcelle_id) {
      conditions.push('pa.parcelle_id = ?');
      params.push(parcelle_id);
    }

    if (agent_id) {
      conditions.push('pa.agent_id = ?');
      params.push(agent_id);
    }

    if (mois_paye) {
      conditions.push('pa.mois_paye = ?');
      params.push(mois_paye);
    }

    if (date_debut) {
      conditions.push('pa.date_paiement >= ?');
      params.push(date_debut);
    }

    if (date_fin) {
      conditions.push('pa.date_paiement <= ?');
      params.push(date_fin);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY pa.date_paiement DESC';

    // Compter le total AVANT la pagination
    let countQuery = 'SELECT COUNT(*) as total FROM paiements pa';
    const countParams = [];
    if (conditions.length > 0) {
      countQuery += ' WHERE ' + conditions.join(' AND ');
      countParams.push(...params);
    }
    const [countResult] = countParams.length > 0 
      ? await pool.execute(countQuery, countParams)
      : await pool.execute(countQuery);
    const total = countResult[0]?.total || 0;

    // Pagination - convertir en nombres entiers et intégrer directement dans la requête
    const limitInt = parseInt(limit, 10) || 50;
    const pageInt = parseInt(page, 10) || 1;
    const offset = Math.max(0, (pageInt - 1) * limitInt);
    
    // Intégrer LIMIT et OFFSET directement dans la requête (sûr car valeurs numériques contrôlées)
    query += ` LIMIT ${limitInt} OFFSET ${offset}`;

    const [paiements] = await pool.execute(query, params);

    res.json({
      success: true,
      data: paiements,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des paiements:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des paiements'
    });
  }
};

// Récupérer un paiement par ID
exports.getPaiementById = async (req, res) => {
  try {
    const { id } = req.params;

    const [paiements] = await pool.execute(
      `SELECT pa.*, 
       p.code_parcelle, p.nom_proprietaire, p.adresse,
       a.nom as agent_nom, a.prenom as agent_prenom, a.matricule as agent_matricule
       FROM paiements pa
       JOIN parcelles p ON pa.parcelle_id = p.id
       JOIN agents a ON pa.agent_id = a.id
       WHERE pa.id = ?`,
      [id]
    );

    if (paiements.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Paiement non trouvé'
      });
    }

    res.json({
      success: true,
      data: paiements[0]
    });
  } catch (error) {
    console.error('Erreur lors de la récupération du paiement:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération du paiement'
    });
  }
};

// Récupérer l'historique de paiement d'une parcelle
exports.getPaiementsByParcelle = async (req, res) => {
  try {
    const { parcelle_id } = req.params;

    const [paiements] = await pool.execute(
      `SELECT pa.*, 
       a.nom as agent_nom, a.prenom as agent_prenom, a.matricule as agent_matricule
       FROM paiements pa
       JOIN agents a ON pa.agent_id = a.id
       WHERE pa.parcelle_id = ?
       ORDER BY pa.mois_paye DESC`,
      [parcelle_id]
    );

    res.json({
      success: true,
      data: paiements
    });
  } catch (error) {
    console.error('Erreur lors de la récupération de l\'historique:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération de l\'historique'
    });
  }
};

// Statistiques des paiements
exports.getStatistics = async (req, res) => {
  try {
    const { date_debut, date_fin, periode = 'mois' } = req.query;

    // Statistiques générales
    let statsQuery = `
      SELECT 
        COUNT(DISTINCT pa.parcelle_id) as parcelles_payees,
        COUNT(pa.id) as nombre_paiements,
        SUM(pa.montant) as montant_total
      FROM paiements pa
    `;

    const params = [];

    if (date_debut && date_fin) {
      statsQuery += ' WHERE pa.date_paiement BETWEEN ? AND ?';
      params.push(date_debut, date_fin);
    }

    const [stats] = await pool.execute(statsQuery, params);

    // Paiements par mois (derniers 12 mois)
    const [paiementsMensuels] = await pool.execute(
      `SELECT 
        DATE_FORMAT(mois_paye, '%Y-%m') as periode,
        COUNT(*) as nombre_paiements,
        SUM(montant) as montant_total,
        COUNT(DISTINCT parcelle_id) as parcelles_payees
       FROM paiements
       ${date_debut && date_fin ? 'WHERE date_paiement BETWEEN ? AND ?' : ''}
       GROUP BY DATE_FORMAT(mois_paye, '%Y-%m')
       ORDER BY periode DESC
       LIMIT 12`,
      params
    );

    // Performance par agent
    const [performanceAgents] = await pool.execute(
      `SELECT 
        a.id, a.nom, a.prenom, a.matricule,
        COUNT(pa.id) as nombre_paiements,
        SUM(pa.montant) as montant_collecte
       FROM agents a
       LEFT JOIN paiements pa ON a.id = pa.agent_id
       ${date_debut && date_fin ? 'WHERE pa.date_paiement BETWEEN ? AND ?' : 'WHERE pa.id IS NOT NULL'}
       GROUP BY a.id, a.nom, a.prenom, a.matricule
       ORDER BY montant_collecte DESC`,
      params
    );

    res.json({
      success: true,
      data: {
        statistiques: stats[0],
        paiements_mensuels: paiementsMensuels,
        performance_agents: performanceAgents
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des statistiques'
    });
  }
};

// Obtenir les mois en retard et le montant pour une parcelle
exports.getMoisEnRetard = async (req, res) => {
  try {
    const { parcelle_id } = req.params;

    // Vérifier que la parcelle existe
    const [parcelles] = await pool.execute(
      'SELECT * FROM parcelles WHERE id = ?',
      [parcelle_id]
    );

    if (parcelles.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Parcelle non trouvée'
      });
    }

    // Récupérer tous les paiements de la parcelle
    const [paiements] = await pool.execute(
      'SELECT mois_paye, montant FROM paiements WHERE parcelle_id = ? ORDER BY mois_paye DESC',
      [parcelle_id]
    );

    // Récupérer le dernier montant payé (pour le montant par défaut)
    const dernierMontant = paiements.length > 0 ? parseFloat(paiements[0].montant) : null;

    // Calculer les mois en retard
    const moisEnRetard = [];
    const moisCourant = new Date();
    moisCourant.setDate(1); // Premier jour du mois
    moisCourant.setHours(0, 0, 0, 0);

    // Si aucun paiement, tous les mois depuis la création de la parcelle sont en retard
    if (paiements.length === 0) {
      const dateCreation = new Date(parcelles[0].date_creation);
      dateCreation.setDate(1);
      dateCreation.setHours(0, 0, 0, 0);

      let moisActuel = new Date(dateCreation);
      while (moisActuel <= moisCourant) {
        moisEnRetard.push({
          mois: new Date(moisActuel),
          mois_str: moisActuel.toISOString().slice(0, 7) + '-01'
        });
        moisActuel = new Date(moisActuel.getFullYear(), moisActuel.getMonth() + 1, 1);
      }
    } else {
      // Trouver le dernier mois payé
      const dernierMoisPaye = new Date(paiements[0].mois_paye);
      dernierMoisPaye.setDate(1);
      dernierMoisPaye.setHours(0, 0, 0, 0);

      // Ajouter tous les mois entre le dernier paiement et le mois courant
      let moisActuel = new Date(dernierMoisPaye);
      moisActuel = new Date(moisActuel.getFullYear(), moisActuel.getMonth() + 1, 1); // Mois suivant

      while (moisActuel <= moisCourant) {
        moisEnRetard.push({
          mois: new Date(moisActuel),
          mois_str: moisActuel.toISOString().slice(0, 7) + '-01'
        });
        moisActuel = new Date(moisActuel.getFullYear(), moisActuel.getMonth() + 1, 1);
      }
    }

    res.json({
      success: true,
      data: {
        mois_en_retard: moisEnRetard,
        montant_par_defaut: dernierMontant,
        nombre_mois_retard: moisEnRetard.length
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des mois en retard:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des mois en retard'
    });
  }
};
