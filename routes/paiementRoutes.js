const express = require('express');
const router = express.Router();
const paiementController = require('../controllers/paiementController');
const { authenticateUser, authenticateAgent, authorizeRole } = require('../middleware/auth');
const { body } = require('express-validator');

// Validations pour la création de paiement
const createPaiementValidation = [
  body('parcelle_id').notEmpty().isInt().withMessage('ID parcelle requis'),
  body('mois_paye').notEmpty().withMessage('Mois payé requis'),
  body('montant').notEmpty().isNumeric().withMessage('Montant requis et doit être un nombre')
];

// Routes accessibles aux agents (mobile)
router.post(
  '/',
  authenticateAgent,
  createPaiementValidation,
  paiementController.createPaiement
);

// Routes accessibles aux utilisateurs admin
router.get(
  '/',
  authenticateUser,
  paiementController.getAllPaiements
);

router.get(
  '/statistics',
  authenticateUser,
  paiementController.getStatistics
);

router.get(
  '/parcelle/:parcelle_id',
  authenticateUser,
  paiementController.getPaiementsByParcelle
);

// Route pour obtenir les mois en retard et le montant (accessible aux agents)
router.get(
  '/parcelle/:parcelle_id/mois-retard',
  authenticateAgent,
  paiementController.getMoisEnRetard
);

router.get(
  '/:id',
  authenticateUser,
  paiementController.getPaiementById
);

module.exports = router;
