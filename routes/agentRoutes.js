const express = require('express');
const router = express.Router();
const agentController = require('../controllers/agentController');
const { authenticateUser, authorizeRole } = require('../middleware/auth');
const { body } = require('express-validator');

// Validations pour la création d'agent
const createAgentValidation = [
  body('nom').notEmpty().withMessage('Nom requis'),
  body('prenom').notEmpty().withMessage('Prénom requis'),
  body('email').isEmail().withMessage('Email invalide'),
  body('telephone').notEmpty().withMessage('Téléphone requis'),
  body('matricule').notEmpty().withMessage('Matricule requis'),
  body('mot_de_passe').isLength({ min: 6 }).withMessage('Mot de passe doit contenir au moins 6 caractères')
];

// Routes accessibles uniquement aux ADMIN
router.post(
  '/',
  authenticateUser,
  authorizeRole('ADMIN'),
  createAgentValidation,
  agentController.createAgent
);

router.get(
  '/',
  authenticateUser,
  agentController.getAllAgents
);

router.get(
  '/:id',
  authenticateUser,
  agentController.getAgentById
);

router.put(
  '/:id',
  authenticateUser,
  authorizeRole('ADMIN'),
  agentController.updateAgent
);

router.patch(
  '/:id/password',
  authenticateUser,
  authorizeRole('ADMIN'),
  agentController.changePassword
);

router.patch(
  '/:id/status',
  authenticateUser,
  authorizeRole('ADMIN'),
  agentController.toggleAgentStatus
);

module.exports = router;
