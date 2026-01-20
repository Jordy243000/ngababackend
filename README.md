# Backend API - Système NGABA

Backend Node.js + Express pour le système de recensement et paiement mensuel des parcelles - Commune de Ngaba (RDC).

## 📋 Prérequis

- Node.js (v16 ou supérieur)
- MySQL (v8.0 ou supérieur)
- npm ou yarn

## 🚀 Installation

1. Installer les dépendances :
```bash
npm install
```

2. Configurer les variables d'environnement :
```bash
cp .env.example .env
```

3. Modifier le fichier `.env` avec vos paramètres de base de données.

4. S'assurer que la base de données MySQL `ngaba_db` existe et que les tables sont créées (voir `database/schema.sql`).

## ▶️ Démarrage

Mode développement (avec nodemon) :
```bash
npm run dev
```

Mode production :
```bash
npm start
```

Le serveur démarre sur `http://localhost:3000`

## 📡 Endpoints API

### Authentification
- `POST /api/auth/login` - Connexion utilisateur admin
- `POST /api/auth/agent/login` - Connexion agent mobile
- `GET /api/auth/verify` - Vérifier le token

### Parcelles
- `POST /api/parcelles` - Créer une parcelle (agent)
- `GET /api/parcelles` - Liste des parcelles (admin)
- `GET /api/parcelles/:id` - Détails d'une parcelle
- `PUT /api/parcelles/:id` - Mettre à jour une parcelle (admin)

### Paiements
- `POST /api/paiements` - Enregistrer un paiement (agent)
- `GET /api/paiements` - Liste des paiements (admin)
- `GET /api/paiements/:id` - Détails d'un paiement
- `GET /api/paiements/parcelle/:parcelle_id` - Historique de paiement
- `GET /api/paiements/statistics` - Statistiques des paiements

### Dashboard
- `GET /api/dashboard/statistics` - Statistiques générales
- `GET /api/dashboard/parcelles-en-retard` - Parcelles en retard

## 🔐 Authentification

Les endpoints protégés nécessitent un header d'authentification :
```
Authorization: Bearer <token>
```

## 📝 Format des réponses

Toutes les réponses suivent le format :
```json
{
  "success": true|false,
  "message": "Message descriptif",
  "data": {}
}
```
