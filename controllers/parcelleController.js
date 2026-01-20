const pool = require('../config/database');
const { validationResult } = require('express-validator');

// Créer une nouvelle parcelle (avec premier paiement obligatoire)
exports.createParcelle = async (req, res) => {
  try {
    console.log('📝 Création de parcelle - Données reçues:', JSON.stringify(req.body, null, 2));
    console.log('👤 Agent depuis token:', req.agent);

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.error('❌ Erreurs de validation:', errors.array());
      return res.status(400).json({
        success: false,
        message: 'Erreurs de validation',
        errors: errors.array()
      });
    }

    const {
      code_parcelle,
      nom_proprietaire,
      adresse,
      localisation,
      latitude,
      longitude,
      type_occupation,
      activite_exercee,
      presence_poubelle,
      gestion_dechets,
      presence_latrines,
      etat_hygiene_general,
      etat_parcelle,
      statut_occupation,
      type_activite,
      remarques,
      montant_paiement,
      mois_paye
    } = req.body;

    // Récupérer l'agent_id depuis le token (authenticateAgent met req.agent)
    const agent_id = req.agent?.id;

    if (!agent_id) {
      console.error('❌ Agent ID manquant. req.agent:', req.agent);
      return res.status(400).json({
        success: false,
        message: 'Agent ID requis. Vérifiez votre authentification.'
      });
    }

    console.log('✅ Agent ID:', agent_id);

    // MAPPING: Valeurs correctes (envoyées par mobile) → Valeurs dans la base (avec encodage corrompu)
    // La base de données a des caractères corrompus à cause de problèmes d'encodage
    const enumMapping = {
      statut_occupation: {
        'Occupée': 'Occup?e',           // Base a 'Occup?e' au lieu de 'Occupée'
        'Non occupée': 'Non occup?e'    // Base a 'Non occup?e' au lieu de 'Non occupée'
      },
      type_activite: {
        'Résidentielle': 'R?sidentielle', // Base a 'R?sidentielle' au lieu de 'Résidentielle'
        'Commerciale': 'Commerciale',    // Pas d'accent, reste identique
        'Mixte': 'Mixte',                // Pas d'accent, reste identique
        'Autre': 'Autre'                 // Pas d'accent, reste identique
      }
    };

    // Valeurs valides pour normalisation (ce que le mobile peut envoyer)
    const validStatutOccupation = ['Occupée', 'Non occupée'];
    const validPresencePoubelle = ['Oui', 'Non'];
    const validGestionDechets = ['Bon', 'Moyen', 'Mauvais'];
    const validPresenceLatrines = ['Oui', 'Non'];
    const validEtatHygieneGeneral = ['Bon', 'Moyen', 'Mauvais'];
    const validEtatParcelle = ['Propre', 'Insalubre'];
    const validTypeActivite = ['Résidentielle', 'Commerciale', 'Mixte', 'Autre'];

    // Fonction de normalisation avec mapping vers valeurs de la base
    const normalizeEnum = (value, validValues, defaultValue, mapping = null) => {
      if (!value) return defaultValue;
      const normalized = String(value).trim();
      // Recherche exacte (insensible à la casse)
      const found = validValues.find(v => v.toLowerCase() === normalized.toLowerCase());
      const result = found || defaultValue;
      
      // Si un mapping existe, convertir vers la valeur de la base
      if (mapping && mapping[result]) {
        return mapping[result];
      }
      return result;
    };

    // Normaliser et mapper statut_occupation vers la valeur de la base
    // normalizeEnum retourne déjà la valeur mappée si un mapping est fourni
    let normalizedStatutOccupation = normalizeEnum(
      statut_occupation, 
      validStatutOccupation, 
      'Occupée',
      enumMapping.statut_occupation
    );
    
    console.log('✅ statut_occupation mappé:', normalizedStatutOccupation, '(reçu:', statut_occupation, ')');

    // Normaliser et valider les autres ENUM (pas de mapping nécessaire, pas d'accents)
    let normalizedPresencePoubelle = normalizeEnum(presence_poubelle, validPresencePoubelle, 'Non');
    if (!validPresencePoubelle.includes(normalizedPresencePoubelle)) normalizedPresencePoubelle = 'Non';

    let normalizedGestionDechets = normalizeEnum(gestion_dechets, validGestionDechets, 'Moyen');
    if (!validGestionDechets.includes(normalizedGestionDechets)) normalizedGestionDechets = 'Moyen';

    let normalizedPresenceLatrines = normalizeEnum(presence_latrines, validPresenceLatrines, 'Non');
    if (!validPresenceLatrines.includes(normalizedPresenceLatrines)) normalizedPresenceLatrines = 'Non';

    let normalizedEtatHygieneGeneral = normalizeEnum(etat_hygiene_general, validEtatHygieneGeneral, 'Moyen');
    if (!validEtatHygieneGeneral.includes(normalizedEtatHygieneGeneral)) normalizedEtatHygieneGeneral = 'Moyen';

    let normalizedEtatParcelle = normalizeEnum(etat_parcelle, validEtatParcelle, 'Propre');
    if (!validEtatParcelle.includes(normalizedEtatParcelle)) normalizedEtatParcelle = 'Propre';

    // Normaliser et mapper type_activite vers la valeur de la base
    // normalizeEnum retourne déjà la valeur mappée si un mapping est fourni
    let normalizedTypeActivite = normalizeEnum(
      type_activite, 
      validTypeActivite, 
      'Résidentielle',
      enumMapping.type_activite
    );
    
    console.log('✅ type_activite mappé:', normalizedTypeActivite, '(reçu:', type_activite, ')');

    // Générer automatiquement le code parcelle s'il n'est pas fourni ou s'il existe déjà
    let finalCodeParcelle = code_parcelle;
    if (!finalCodeParcelle || finalCodeParcelle.trim() === '') {
      // Générer un code unique basé sur le timestamp
      finalCodeParcelle = `PARC-${Date.now()}`;
    }

    // Vérifier que le code parcelle est unique
    let [existing] = await pool.execute(
      'SELECT id FROM parcelles WHERE code_parcelle = ?',
      [finalCodeParcelle]
    );

    // Si le code existe déjà, générer un nouveau code unique
    let attempts = 0;
    while (existing.length > 0 && attempts < 10) {
      finalCodeParcelle = `PARC-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      [existing] = await pool.execute(
        'SELECT id FROM parcelles WHERE code_parcelle = ?',
        [finalCodeParcelle]
      );
      attempts++;
    }

    if (existing.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Impossible de générer un code parcelle unique. Veuillez réessayer.'
      });
    }

    // Log des valeurs normalisées avant insertion
    console.log('📋 Valeurs normalisées pour insertion:');
    console.log('  - statut_occupation:', normalizedStatutOccupation);
    console.log('  - presence_poubelle:', normalizedPresencePoubelle);
    console.log('  - gestion_dechets:', normalizedGestionDechets);
    console.log('  - presence_latrines:', normalizedPresenceLatrines);
    console.log('  - etat_hygiene_general:', normalizedEtatHygieneGeneral);
    console.log('  - etat_parcelle:', normalizedEtatParcelle);
    console.log('  - type_activite:', normalizedTypeActivite);

    // Démarrer une transaction
    const connection = await pool.getConnection();
    await connection.beginTransaction();

    try {
      // UTILISER DIRECTEMENT LES VALEURS MAPPÉES (déjà converties vers les valeurs de la base)
      // Ces valeurs sont garanties d'exister dans la base de données
      const finalStatutOccupation = normalizedStatutOccupation; // Déjà mappé vers 'Occup?e'
      const finalPresencePoubelle = normalizedPresencePoubelle;
      const finalGestionDechets = normalizedGestionDechets;
      const finalPresenceLatrines = normalizedPresenceLatrines;
      const finalEtatHygieneGeneral = normalizedEtatHygieneGeneral;
      const finalEtatParcelle = normalizedEtatParcelle;
      const finalTypeActivite = normalizedTypeActivite; // Déjà mappé vers 'R?sidentielle'

      console.log('🔒 Valeurs FINALES garanties valides:', {
        statut_occupation: finalStatutOccupation,
        presence_poubelle: finalPresencePoubelle,
        etat_parcelle: finalEtatParcelle
      });

      // Valider et convertir latitude/longitude
      const finalLatitude = latitude != null && latitude !== '' ? parseFloat(latitude) : null;
      const finalLongitude = longitude != null && longitude !== '' ? parseFloat(longitude) : null;
      
      // Validation des coordonnées GPS si fournies
      if (finalLatitude !== null && (isNaN(finalLatitude) || finalLatitude < -90 || finalLatitude > 90)) {
        throw new Error('Latitude invalide. Doit être entre -90 et 90.');
      }
      if (finalLongitude !== null && (isNaN(finalLongitude) || finalLongitude < -180 || finalLongitude > 180)) {
        throw new Error('Longitude invalide. Doit être entre -180 et 180.');
      }

      // Insérer la parcelle avec les valeurs FINALES garanties valides
      const values = [
        finalCodeParcelle, nom_proprietaire, adresse, localisation || null,
        finalLatitude, finalLongitude,
        type_occupation || null, activite_exercee || null, finalPresencePoubelle,
        finalGestionDechets, finalPresenceLatrines, finalEtatHygieneGeneral,
        finalEtatParcelle, finalStatutOccupation, finalTypeActivite, remarques || null, agent_id
      ];
      
      console.log('💾 Valeurs à insérer:', values.map((v, i) => `[${i}]=${v}`).join(', '));
      
      const [result] = await connection.execute(
        `INSERT INTO parcelles (
          code_parcelle, nom_proprietaire, adresse, localisation, latitude, longitude,
          type_occupation, activite_exercee, presence_poubelle,
          gestion_dechets, presence_latrines, etat_hygiene_general,
          etat_parcelle, statut_occupation, type_activite, remarques, agent_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        values
      );

      const parcelle_id = result.insertId;

      // Générer le numéro de reçu unique
      const numero_recu = `REC-${Date.now()}-${parcelle_id}`;

      // Insérer le premier paiement (obligatoire)
      if (!montant_paiement || !mois_paye) {
        throw new Error('Le premier paiement est obligatoire lors de l\'enregistrement');
      }

      await connection.execute(
        `INSERT INTO paiements (
          parcelle_id, agent_id, mois_paye, montant, numero_recu
        ) VALUES (?, ?, ?, ?, ?)`,
        [parcelle_id, agent_id, mois_paye, montant_paiement, numero_recu]
      );

      await connection.commit();

      // Récupérer la parcelle complète avec le paiement et les infos de l'agent
      const [parcelles] = await pool.execute(
        `SELECT p.*, 
         (SELECT numero_recu FROM paiements WHERE parcelle_id = p.id ORDER BY id DESC LIMIT 1) as numero_recu,
         (SELECT montant FROM paiements WHERE parcelle_id = p.id ORDER BY id DESC LIMIT 1) as montant_paye,
         (SELECT mois_paye FROM paiements WHERE parcelle_id = p.id ORDER BY id DESC LIMIT 1) as mois_paye,
         (SELECT date_paiement FROM paiements WHERE parcelle_id = p.id ORDER BY id DESC LIMIT 1) as date_paiement,
         a.nom as agent_nom, a.prenom as agent_prenom, a.matricule as agent_matricule
         FROM parcelles p
         JOIN agents a ON p.agent_id = a.id
         WHERE p.id = ?`,
        [parcelle_id]
      );

      console.log('✅ Parcelle créée avec succès, ID:', parcelle_id);
      res.status(201).json({
        success: true,
        message: 'Parcelle créée avec succès',
        data: parcelles[0]
      });
    } catch (error) {
      await connection.rollback();
      console.error('❌ Erreur dans la transaction:', error);
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    console.error('❌ Erreur lors de la création de la parcelle:', error);
    console.error('Stack:', error.stack);
    console.error('Code erreur:', error.code);
    console.error('Message erreur:', error.message);
    
    // Gestion spécifique des erreurs MySQL
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({
        success: false,
        message: 'Code parcelle ou numéro de reçu déjà existant'
      });
    }

    // Erreur de troncature de données (ENUM invalide) - Log complet pour diagnostic
    const errorMessage = String(error.message || '');
    if (error.code === 'WARN_DATA_TRUNCATED' || 
        error.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD' ||
        errorMessage.includes('Data truncated') ||
        errorMessage.includes('statut_occupation')) {
      
      console.error('⚠️  ⚠️  ⚠️  ERREUR ENUM DÉTECTÉE ⚠️  ⚠️  ⚠️');
      console.error('   Code erreur:', error.code);
      console.error('   Message:', error.message);
      console.error('   Valeurs reçues dans req.body:', {
        statut_occupation: req.body.statut_occupation,
        type_statut_occupation: typeof req.body.statut_occupation,
        presence_poubelle: req.body.presence_poubelle,
        etat_parcelle: req.body.etat_parcelle
      });
      
      // Retourner un message d'erreur plus détaillé en développement
      const detailedMessage = process.env.NODE_ENV === 'development' 
        ? `Erreur ENUM: ${error.message}. Valeur reçue pour statut_occupation: "${req.body.statut_occupation}"`
        : 'Erreur de validation des données ENUM. Veuillez réessayer.';
      
      return res.status(400).json({
        success: false,
        message: detailedMessage,
        error: process.env.NODE_ENV === 'development' ? {
          code: error.code,
          message: error.message,
          receivedValue: req.body.statut_occupation
        } : undefined
      });
    }

    res.status(500).json({
      success: false,
      message: error.message || 'Erreur serveur lors de la création de la parcelle',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Récupérer toutes les parcelles avec filtres
exports.getAllParcelles = async (req, res) => {
  try {
    const {
      search,
      statut_paiement,
      agent_id,
      type_activite,
      page = 1,
      limit = 50
    } = req.query;

    let query = `
      SELECT 
        p.id, p.code_parcelle, p.nom_proprietaire, p.adresse, p.localisation,
        p.type_occupation, p.activite_exercee, p.presence_poubelle,
        p.gestion_dechets, p.presence_latrines, p.etat_hygiene_general,
        p.etat_parcelle, p.statut_occupation, p.type_activite, p.remarques,
        p.agent_id, p.date_creation, p.date_modification,
        COUNT(pa.id) as nombre_paiements,
        MAX(pa.mois_paye) as dernier_paiement_mois,
        COALESCE(SUM(pa.montant), 0) as montant_total_paye
      FROM parcelles p
      LEFT JOIN paiements pa ON p.id = pa.parcelle_id
    `;

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push('(p.nom_proprietaire LIKE ? OR p.code_parcelle LIKE ? OR p.adresse LIKE ?)');
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    if (agent_id) {
      conditions.push('p.agent_id = ?');
      params.push(agent_id);
    }

    if (type_activite) {
      conditions.push('p.type_activite = ?');
      params.push(type_activite);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' GROUP BY p.id ORDER BY p.date_creation DESC';

    // Pagination - convertir en nombres entiers et intégrer directement dans la requête
    // MySQL2 peut avoir des problèmes avec LIMIT/OFFSET en paramètres préparés
    const limitInt = parseInt(limit, 10) || 50;
    const pageInt = parseInt(page, 10) || 1;
    const offset = Math.max(0, (pageInt - 1) * limitInt);
    
    // Intégrer LIMIT et OFFSET directement dans la requête (sûr car valeurs numériques contrôlées)
    query += ` LIMIT ${limitInt} OFFSET ${offset}`;

    const [parcellesRaw] = await pool.execute(query, params);

    // Calculer le statut de paiement en JavaScript
    const moisCourant = new Date().toISOString().slice(0, 7) + '-01';
    const parcelles = parcellesRaw.map(parcelle => {
      let statut_paiement = 'Jamais payé';
      if (parcelle.dernier_paiement_mois) {
        const dernierPaiement = new Date(parcelle.dernier_paiement_mois).toISOString().slice(0, 7) + '-01';
        if (dernierPaiement >= moisCourant) {
          statut_paiement = 'À jour';
        } else {
          statut_paiement = 'En retard';
        }
      }
      return {
        ...parcelle,
        statut_paiement,
        montant_total_paye: parseFloat(parcelle.montant_total_paye || 0)
      };
    });

    // Filtrer par statut_paiement si demandé
    let parcellesFiltrees = parcelles;
    if (statut_paiement) {
      parcellesFiltrees = parcelles.filter(p => p.statut_paiement === statut_paiement);
    }

    // Compter le total AVANT le filtrage par statut_paiement (sans pagination)
    // Note: Le filtrage par statut_paiement se fait en JS, donc on compte toutes les parcelles
    let countQuery = 'SELECT COUNT(DISTINCT p.id) as total FROM parcelles p';
    const countParams = [];
    if (conditions.length > 0) {
      countQuery += ' WHERE ' + conditions.join(' AND ');
      // Copier les paramètres de recherche (sans LIMIT/OFFSET qui n'existent pas dans params maintenant)
      countParams.push(...params);
    }
    const [countResult] = countParams.length > 0 
      ? await pool.execute(countQuery, countParams)
      : await pool.execute(countQuery);
    
    // Si on filtre par statut_paiement, le total doit être ajusté après filtrage
    let total = countResult[0]?.total || 0;
    if (statut_paiement) {
      // Le total réel est le nombre de parcelles filtrées
      total = parcellesFiltrees.length;
    }

    res.json({
      success: true,
      data: parcellesFiltrees,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des parcelles:', error);
    console.error('Stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des parcelles',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Récupérer une parcelle par ID
exports.getParcelleById = async (req, res) => {
  try {
    const { id } = req.params;

    const [parcelles] = await pool.execute(
      `SELECT p.*, 
       a.nom as agent_nom, a.prenom as agent_prenom, a.matricule as agent_matricule
       FROM parcelles p
       LEFT JOIN agents a ON p.agent_id = a.id
       WHERE p.id = ?`,
      [id]
    );

    if (parcelles.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Parcelle non trouvée'
      });
    }

    // Récupérer l'historique des paiements
    const [paiements] = await pool.execute(
      'SELECT * FROM paiements WHERE parcelle_id = ? ORDER BY mois_paye DESC',
      [id]
    );

    res.json({
      success: true,
      data: {
        ...parcelles[0],
        paiements
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération de la parcelle:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération de la parcelle'
    });
  }
};

// Mettre à jour une parcelle
exports.updateParcelle = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Ne pas permettre la modification de certains champs
    delete updates.code_parcelle;
    delete updates.agent_id;
    delete updates.date_creation;

    const allowedFields = [
      'nom_proprietaire', 'adresse', 'localisation', 'latitude', 'longitude',
      'type_occupation', 'activite_exercee', 'presence_poubelle', 'gestion_dechets',
      'presence_latrines', 'etat_hygiene_general', 'etat_parcelle',
      'statut_occupation', 'type_activite', 'remarques'
    ];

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
      `UPDATE parcelles SET ${fieldsToUpdate.join(', ')} WHERE id = ?`,
      values
    );

    const [updated] = await pool.execute(
      'SELECT * FROM parcelles WHERE id = ?',
      [id]
    );

    res.json({
      success: true,
      message: 'Parcelle mise à jour avec succès',
      data: updated[0]
    });
  } catch (error) {
    console.error('Erreur lors de la mise à jour de la parcelle:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la mise à jour de la parcelle'
    });
  }
};
