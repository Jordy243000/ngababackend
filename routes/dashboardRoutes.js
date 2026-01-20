const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { authenticateUser } = require('../middleware/auth');

// Route pour récupérer les parcelles avec coordonnées GPS pour la carte
router.get('/parcelles-carte', authenticateUser, async (req, res) => {
  try {
    console.log('🗺️ [CARTE] Récupération des parcelles pour la carte');
    
    // Récupérer toutes les parcelles avec leurs coordonnées GPS et statut
    const [parcelles] = await pool.execute(
      `SELECT 
        p.id,
        p.code_parcelle,
        p.nom_proprietaire,
        p.adresse,
        p.localisation,
        p.latitude,
        p.longitude,
        p.etat_parcelle,
        p.statut_occupation,
        p.type_activite,
        MAX(pa.mois_paye) as dernier_paiement_mois,
        CASE 
          WHEN MAX(pa.mois_paye) >= DATE_FORMAT(NOW(), '%Y-%m-01') THEN 'À jour'
          WHEN MAX(pa.mois_paye) IS NULL THEN 'Jamais payé'
          ELSE 'En retard'
        END as statut_paiement
       FROM parcelles p
       LEFT JOIN paiements pa ON p.id = pa.parcelle_id
       WHERE p.latitude IS NOT NULL AND p.longitude IS NOT NULL
       GROUP BY p.id, p.code_parcelle, p.nom_proprietaire, p.adresse, 
                p.localisation, p.latitude, p.longitude, p.etat_parcelle, 
                p.statut_occupation, p.type_activite`
    );

    // Déterminer le statut "en ordre" / "non en ordre" pour chaque parcelle
    const moisCourant = new Date().toISOString().slice(0, 7) + '-01';
    const parcellesAvecStatut = parcelles.map(parcelle => {
      const statutPaiement = parcelle.statut_paiement;
      const etatParcelle = parcelle.etat_parcelle;
      
      // Une parcelle est "en ordre" si :
      // - Paiement à jour (statut_paiement = 'À jour')
      // - ET état de la parcelle = 'Propre'
      const enOrdre = statutPaiement === 'À jour' && etatParcelle === 'Propre';
      
      return {
        id: parcelle.id,
        code_parcelle: parcelle.code_parcelle,
        nom_proprietaire: parcelle.nom_proprietaire,
        adresse: parcelle.adresse,
        localisation: parcelle.localisation,
        latitude: parseFloat(parcelle.latitude),
        longitude: parseFloat(parcelle.longitude),
        etat_parcelle: parcelle.etat_parcelle,
        statut_occupation: parcelle.statut_occupation,
        type_activite: parcelle.type_activite,
        statut_paiement: statutPaiement,
        en_ordre: enOrdre,
        dernier_paiement_mois: parcelle.dernier_paiement_mois
      };
    });

    console.log(`✅ [CARTE] ${parcellesAvecStatut.length} parcelles avec coordonnées GPS récupérées`);
    
    res.json({
      success: true,
      data: parcellesAvecStatut
    });
  } catch (error) {
    console.error('❌ [CARTE] Erreur lors de la récupération des parcelles pour la carte:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des parcelles pour la carte',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Statistiques du tableau de bord
router.get('/statistics', authenticateUser, async (req, res) => {
  try {
    // Nombre total de parcelles
    const [totalParcelles] = await pool.execute(
      'SELECT COUNT(*) as total FROM parcelles'
    );

    // Montant total encaissé
    const [totalEncaissements] = await pool.execute(
      'SELECT SUM(montant) as total FROM paiements'
    );

    // Nombre de parcelles à jour vs en retard
    const [statutParcellesRaw] = await pool.execute(
      `SELECT 
        p.id,
        MAX(pa.mois_paye) as dernier_paiement
       FROM parcelles p
       LEFT JOIN paiements pa ON p.id = pa.parcelle_id
       GROUP BY p.id`
    );

    // Calculer les statuts manuellement
    const statutParcelles = {
      'À jour': 0,
      'En retard': 0,
      'Jamais payé': 0
    };

    const moisCourant = new Date().toISOString().slice(0, 7) + '-01';
    
    statutParcellesRaw.forEach(row => {
      if (!row.dernier_paiement) {
        statutParcelles['Jamais payé']++;
      } else {
        const dernierPaiement = new Date(row.dernier_paiement).toISOString().slice(0, 7) + '-01';
        if (dernierPaiement >= moisCourant) {
          statutParcelles['À jour']++;
        } else {
          statutParcelles['En retard']++;
        }
      }
    });

    // Convertir en format attendu
    const statutParcellesFormatted = Object.entries(statutParcelles).map(([statut, nombre]) => ({
      statut,
      nombre
    }));

    // Recouvrement du mois en cours
    const moisEnCours = new Date().toISOString().slice(0, 7) + '-01';
    const [recouvrementMois] = await pool.execute(
      `SELECT 
        COUNT(DISTINCT parcelle_id) as parcelles_payees,
        SUM(montant) as montant_encaisse
       FROM paiements
       WHERE mois_paye = ?`,
      [moisEnCours]
    );

    // Paiements des 6 derniers mois
    const [paiementsMensuels] = await pool.execute(
      `SELECT 
        DATE_FORMAT(mois_paye, '%Y-%m') as periode,
        COUNT(*) as nombre_paiements,
        SUM(montant) as montant_total,
        COUNT(DISTINCT parcelle_id) as parcelles_payees
       FROM paiements
       WHERE mois_paye >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
       GROUP BY DATE_FORMAT(mois_paye, '%Y-%m')
       ORDER BY periode DESC`
    );

    res.json({
      success: true,
      data: {
        total_parcelles: totalParcelles[0].total || 0,
        montant_total_encaissé: parseFloat(totalEncaissements[0].total || 0),
        statut_parcelles: statutParcellesFormatted,
        recouvrement_mois_cours: {
          parcelles_payees: recouvrementMois[0].parcelles_payees || 0,
          montant_encaisse: parseFloat(recouvrementMois[0].montant_encaisse || 0)
        },
        paiements_mensuels: paiementsMensuels
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques:', error);
    console.error('Stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des statistiques',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Liste des parcelles en retard
router.get('/parcelles-en-retard', authenticateUser, async (req, res) => {
  try {
    const { limit = 50 } = req.query;

    // Récupérer toutes les parcelles avec leur dernier paiement
    const [parcellesRaw] = await pool.execute(
      `SELECT p.*, 
       MAX(pa.mois_paye) as dernier_paiement_mois
       FROM parcelles p
       LEFT JOIN paiements pa ON p.id = pa.parcelle_id
       GROUP BY p.id`
    );

    // Filtrer et calculer les retards en JavaScript
    const moisCourant = new Date().toISOString().slice(0, 7) + '-01';
    const parcellesEnRetard = parcellesRaw
      .filter(parcelle => {
        if (!parcelle.dernier_paiement_mois) {
          return true; // Jamais payé
        }
        const dernierPaiement = new Date(parcelle.dernier_paiement_mois).toISOString().slice(0, 7) + '-01';
        return dernierPaiement < moisCourant;
      })
      .map(parcelle => {
        let moisRetard = null;
        if (parcelle.dernier_paiement_mois) {
          const dernierPaiement = new Date(parcelle.dernier_paiement_mois);
          const dateCourante = new Date(moisCourant);
          const diffTime = dateCourante - dernierPaiement;
          const diffMonths = Math.floor(diffTime / (1000 * 60 * 60 * 24 * 30));
          moisRetard = diffMonths;
        }
        return {
          ...parcelle,
          mois_retard: moisRetard
        };
      })
      .sort((a, b) => {
        // Trier par mois de retard (les plus en retard en premier)
        if (a.mois_retard === null && b.mois_retard === null) return 0;
        if (a.mois_retard === null) return 1;
        if (b.mois_retard === null) return -1;
        return b.mois_retard - a.mois_retard;
      })
      .slice(0, parseInt(limit));

    res.json({
      success: true,
      data: parcellesEnRetard
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des parcelles en retard:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des parcelles en retard',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Statistiques financières détaillées
router.get('/financieres', authenticateUser, async (req, res) => {
  try {
    const { periode = 'total' } = req.query; // total, annuel, mensuel, hebdomadaire, journalier
    
    let dateCondition = '';
    let groupBy = '';
    let dateFormat = '';
    
    switch (periode) {
      case 'annuel':
        dateCondition = "WHERE DATE_FORMAT(date_paiement, '%Y') = DATE_FORMAT(NOW(), '%Y')";
        groupBy = "GROUP BY DATE_FORMAT(date_paiement, '%Y-%m')";
        dateFormat = "DATE_FORMAT(date_paiement, '%Y-%m')";
        break;
      case 'mensuel':
        dateCondition = "WHERE DATE_FORMAT(date_paiement, '%Y-%m') = DATE_FORMAT(NOW(), '%Y-%m')";
        groupBy = "GROUP BY DATE(date_paiement)";
        dateFormat = "DATE(date_paiement)";
        break;
      case 'hebdomadaire':
        dateCondition = "WHERE date_paiement >= DATE_SUB(NOW(), INTERVAL 7 DAY)";
        groupBy = "GROUP BY DATE(date_paiement)";
        dateFormat = "DATE(date_paiement)";
        break;
      case 'journalier':
        dateCondition = "WHERE DATE(date_paiement) = CURDATE()";
        groupBy = "GROUP BY HOUR(date_paiement)";
        dateFormat = "HOUR(date_paiement)";
        break;
      default: // total
        dateCondition = '';
        groupBy = '';
    }

    // Montant total
    const [total] = await pool.execute(
      `SELECT SUM(montant) as montant_total FROM paiements ${dateCondition}`
    );

    // Répartition par période
    let repartition = [];
    if (groupBy) {
      const [data] = await pool.execute(
        `SELECT ${dateFormat} as periode, SUM(montant) as montant, COUNT(*) as nombre_paiements
         FROM paiements
         ${dateCondition}
         ${groupBy}
         ORDER BY periode DESC`
      );
      repartition = data;
    }

    // Top agents par montant collecté
    const [topAgents] = await pool.execute(
      `SELECT a.id, a.nom, a.prenom, a.matricule, 
              SUM(pa.montant) as montant_collecte, 
              COUNT(pa.id) as nombre_paiements
       FROM agents a
       LEFT JOIN paiements pa ON a.id = pa.agent_id
       ${dateCondition.replace('date_paiement', 'pa.date_paiement') || 'WHERE pa.id IS NOT NULL'}
       GROUP BY a.id, a.nom, a.prenom, a.matricule
       ORDER BY montant_collecte DESC
       LIMIT 10`
    );

    res.json({
      success: true,
      data: {
        periode,
        montant_total: parseFloat(total[0].montant_total || 0),
        repartition,
        top_agents: topAgents
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques financières:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur'
    });
  }
});

// Statistiques parcelles détaillées
router.get('/parcelles', authenticateUser, async (req, res) => {
  console.log('📊 [STATS PARCELLES] Route appelée');
  try {
    console.log('📊 [STATS PARCELLES] Début récupération statistiques parcelles');
    
    // Répartition par type d'activité
    let typeActivite = [];
    try {
      console.log('  → [STATS PARCELLES] Requête type_activite...');
      const [result] = await pool.execute(
        `SELECT type_activite, COUNT(*) as nombre
         FROM parcelles
         WHERE type_activite IS NOT NULL AND type_activite != ''
         GROUP BY type_activite`
      );
      console.log('  → [STATS PARCELLES] Résultat brut type_activite:', result);
      // Normaliser les valeurs corrompues
      typeActivite = result.map(item => ({
        type_activite: item.type_activite ? String(item.type_activite).replace(/\?/g, 'é').replace(/\?/g, 'é') : 'Autre',
        nombre: parseInt(item.nombre)
      }));
      console.log('  ✅ [STATS PARCELLES] type_activite récupéré:', typeActivite.length, 'résultats');
    } catch (err) {
      console.error('  ❌ [STATS PARCELLES] Erreur lors de la récupération type_activite:', err.message);
      console.error('  Stack:', err.stack);
      console.error('  Code:', err.code);
    }

    // Répartition par statut d'occupation
    let statutOccupation = [];
    try {
      console.log('  → Requête statut_occupation...');
      const [result] = await pool.execute(
        `SELECT statut_occupation, COUNT(*) as nombre
         FROM parcelles
         WHERE statut_occupation IS NOT NULL
         GROUP BY statut_occupation`
      );
      // Normaliser les valeurs corrompues
      statutOccupation = result.map(item => ({
        statut_occupation: item.statut_occupation ? String(item.statut_occupation).replace(/\?/g, 'é').replace(/\?/g, 'é') : 'Occupée',
        nombre: parseInt(item.nombre)
      }));
      console.log('  ✅ statut_occupation récupéré:', statutOccupation.length, 'résultats');
    } catch (err) {
      console.error('  ❌ Erreur lors de la récupération statut_occupation:', err.message);
      console.error('  Stack:', err.stack);
    }

    // Répartition par état de la parcelle
    let etatParcelle = [];
    try {
      console.log('  → Requête etat_parcelle...');
      const [result] = await pool.execute(
        `SELECT etat_parcelle, COUNT(*) as nombre
         FROM parcelles
         GROUP BY etat_parcelle`
      );
      etatParcelle = result.map(item => ({
        etat_parcelle: item.etat_parcelle || 'Propre',
        nombre: parseInt(item.nombre)
      }));
      console.log('  ✅ etat_parcelle récupéré:', etatParcelle.length, 'résultats');
    } catch (err) {
      console.error('  ❌ Erreur lors de la récupération etat_parcelle:', err.message);
      console.error('  Stack:', err.stack);
    }

    // Parcelles par agent
    let parAgent = [];
    try {
      console.log('  → Requête par_agent...');
      // Utiliser une sous-requête pour éviter les problèmes GROUP BY
      const [result] = await pool.execute(
        `SELECT 
          p.agent_id,
          COUNT(*) as nombre_parcelles,
          (SELECT nom FROM agents WHERE id = p.agent_id) as nom,
          (SELECT prenom FROM agents WHERE id = p.agent_id) as prenom,
          (SELECT matricule FROM agents WHERE id = p.agent_id) as matricule
         FROM parcelles p
         WHERE p.agent_id IS NOT NULL
         GROUP BY p.agent_id
         ORDER BY nombre_parcelles DESC`
      );
      parAgent = result.map(item => ({
        id: item.agent_id,
        nom: item.nom || '',
        prenom: item.prenom || '',
        matricule: item.matricule || '',
        nombre_parcelles: parseInt(item.nombre_parcelles || 0)
      }));
      console.log('  ✅ par_agent récupéré:', parAgent.length, 'résultats');
    } catch (err) {
      console.error('  ❌ Erreur lors de la récupération par_agent:', err.message);
      console.error('  Stack:', err.stack);
      // Essayer une requête alternative plus simple
      try {
        const [simpleResult] = await pool.execute(
          `SELECT agent_id, COUNT(*) as nombre_parcelles
           FROM parcelles
           WHERE agent_id IS NOT NULL
           GROUP BY agent_id
           ORDER BY nombre_parcelles DESC`
        );
        // Récupérer les agents un par un pour éviter les erreurs
        parAgent = [];
        for (const item of simpleResult) {
          try {
            const [agentData] = await pool.execute(
              'SELECT id, nom, prenom, matricule FROM agents WHERE id = ?',
              [item.agent_id]
            );
            if (agentData && agentData.length > 0) {
              parAgent.push({
                id: item.agent_id,
                nom: agentData[0].nom || '',
                prenom: agentData[0].prenom || '',
                matricule: agentData[0].matricule || '',
                nombre_parcelles: parseInt(item.nombre_parcelles || 0)
              });
            } else {
              parAgent.push({
                id: item.agent_id,
                nom: '',
                prenom: '',
                matricule: '',
                nombre_parcelles: parseInt(item.nombre_parcelles || 0)
              });
            }
          } catch (e) {
            console.error(`  ⚠️ Erreur pour agent_id ${item.agent_id}:`, e.message);
            parAgent.push({
              id: item.agent_id,
              nom: '',
              prenom: '',
              matricule: '',
              nombre_parcelles: parseInt(item.nombre_parcelles || 0)
            });
          }
        }
        console.log('  ✅ par_agent récupéré avec requête alternative:', parAgent.length, 'résultats');
      } catch (simpleErr) {
        console.error('  ❌ Erreur même avec requête alternative:', simpleErr.message);
        console.error('  Stack:', simpleErr.stack);
      }
    }

    // Parcelles créées par mois (12 derniers mois)
    let parcellesMensuelles = [];
    try {
      console.log('  → Requête parcelles_mensuelles...');
      const [result] = await pool.execute(
        `SELECT DATE_FORMAT(date_creation, '%Y-%m') as mois, COUNT(*) as nombre
         FROM parcelles
         WHERE date_creation >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
         GROUP BY DATE_FORMAT(date_creation, '%Y-%m')
         ORDER BY mois DESC`
      );
      parcellesMensuelles = result.map(item => ({
        mois: item.mois || '',
        nombre: parseInt(item.nombre || 0)
      }));
      console.log('  ✅ parcelles_mensuelles récupéré:', parcellesMensuelles.length, 'résultats');
    } catch (err) {
      console.error('  ❌ Erreur lors de la récupération parcelles_mensuelles:', err.message);
      console.error('  Stack:', err.stack);
    }

    console.log('📊 Toutes les données récupérées avec succès');
    console.log('  - type_activite:', typeActivite.length);
    console.log('  - statut_occupation:', statutOccupation.length);
    console.log('  - etat_parcelle:', etatParcelle.length);
    console.log('  - par_agent:', parAgent.length);
    console.log('  - parcelles_mensuelles:', parcellesMensuelles.length);

    const responseData = {
      success: true,
      data: {
        type_activite: typeActivite || [],
        statut_occupation: statutOccupation || [],
        etat_parcelle: etatParcelle || [],
        par_agent: parAgent || [],
        parcelles_mensuelles: parcellesMensuelles || []
      }
    };

    console.log('📊 [STATS PARCELLES] Données préparées:', {
      type_activite_count: responseData.data.type_activite.length,
      statut_occupation_count: responseData.data.statut_occupation.length,
      etat_parcelle_count: responseData.data.etat_parcelle.length,
      par_agent_count: responseData.data.par_agent.length,
      parcelles_mensuelles_count: responseData.data.parcelles_mensuelles.length
    });

    res.json(responseData);
  } catch (error) {
    console.error('❌ [STATS PARCELLES] ERREUR GLOBALE:', error);
    console.error('  Message:', error.message);
    console.error('  Stack:', error.stack);
    console.error('  Code:', error.code);
    console.error('  Name:', error.name);
    
    // Toujours retourner une réponse, même en cas d'erreur
    res.status(500).json({
      success: false,
      message: 'Erreur serveur lors de la récupération des statistiques parcelles',
      error: process.env.NODE_ENV === 'development' ? {
        message: error.message,
        code: error.code,
        name: error.name,
        stack: error.stack
      } : undefined,
      data: {
        type_activite: [],
        statut_occupation: [],
        etat_parcelle: [],
        par_agent: [],
        parcelles_mensuelles: []
      }
    });
  }
});

// Parcelles payées ce mois
router.get('/paiements-mois', authenticateUser, async (req, res) => {
  try {
    const moisCourant = new Date().toISOString().slice(0, 7) + '-01';

    // Parcelles payées ce mois
    const [payees] = await pool.execute(
      `SELECT DISTINCT p.*, 
              pa.mois_paye, pa.montant, pa.date_paiement, pa.numero_recu,
              a.nom as agent_nom, a.prenom as agent_prenom
       FROM parcelles p
       INNER JOIN paiements pa ON p.id = pa.parcelle_id
       LEFT JOIN agents a ON pa.agent_id = a.id
       WHERE pa.mois_paye = ?`,
      [moisCourant]
    );

    // Total parcelles
    const [totalParcelles] = await pool.execute('SELECT COUNT(*) as total FROM parcelles');
    const total = totalParcelles[0].total;
    const payeesCount = payees.length;
    const nonPayeesCount = total - payeesCount;

    // Montant total encaissé ce mois
    const [montantTotal] = await pool.execute(
      `SELECT SUM(montant) as total FROM paiements WHERE mois_paye = ?`,
      [moisCourant]
    );

    // Parcelles non payées ce mois
    const [nonPayees] = await pool.execute(
      `SELECT p.*, MAX(pa.mois_paye) as dernier_paiement
       FROM parcelles p
       LEFT JOIN paiements pa ON p.id = pa.parcelle_id
       WHERE p.id NOT IN (
         SELECT DISTINCT parcelle_id FROM paiements WHERE mois_paye = ?
       )
       GROUP BY p.id
       LIMIT 50`,
      [moisCourant]
    );

    res.json({
      success: true,
      data: {
        total_parcelles: total,
        payees: payeesCount,
        non_payees: nonPayeesCount,
        montant_total: parseFloat(montantTotal[0].total || 0),
        liste_payees: payees,
        liste_non_payees: nonPayees.slice(0, 20) // Limiter à 20 pour l'affichage
      }
    });
  } catch (error) {
    console.error('Erreur lors de la récupération des paiements du mois:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur serveur'
    });
  }
});

module.exports = router;
