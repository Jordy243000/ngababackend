const express = require('express');
const router = express.Router();
const parcelleController = require('../controllers/parcelleController');
const { authenticateUser, authenticateAgent, authorizeRole } = require('../middleware/auth');
const { body } = require('express-validator');

// Validations pour la création de parcelle
const createParcelleValidation = [
  body('code_parcelle').optional(), // Généré automatiquement si non fourni
  body('nom_proprietaire').notEmpty().withMessage('Nom du propriétaire requis'),
  body('adresse').notEmpty().withMessage('Adresse requise'),
  body('montant_paiement').notEmpty().isNumeric().withMessage('Montant de paiement requis et doit être un nombre'),
  body('mois_paye').notEmpty().withMessage('Mois payé requis')
];

// Routes accessibles aux agents (mobile)
router.post(
  '/',
  authenticateAgent,
  createParcelleValidation,
  parcelleController.createParcelle
);

// Routes accessibles aux utilisateurs admin
router.get(
  '/',
  authenticateUser,
  parcelleController.getAllParcelles
);

router.get(
  '/:id',
  authenticateUser,
  parcelleController.getParcelleById
);

router.put(
  '/:id',
  authenticateUser,
  authorizeRole('ADMIN'),
  parcelleController.updateParcelle
);

module.exports = router;
