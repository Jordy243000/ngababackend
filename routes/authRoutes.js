const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

// Authentification utilisateurs admin
router.post('/login', authController.loginUser);

// Authentification agents (mobile)
router.post('/agent/login', authController.loginAgent);

// Vérifier le token
router.get('/verify', authController.verifyToken);

module.exports = router;
