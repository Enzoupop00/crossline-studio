# Mise à jour automatique avec GitHub

## La première fois
1. Crée un compte sur https://github.com puis un dépôt **public** nommé `crossline-studio`.
   (Public : tout le monde pourra lire le code. Ne mets jamais de mot de passe ni de jeton dedans.)
2. Dézippe ce dossier, puis sur la page du dépôt : **Add file > Upload files**.
   Glisse **tout le contenu** du dossier (y compris le dossier `.github`), puis **Commit changes**.
3. Onglet **Actions** : « Publier une version » tourne pendant quelques minutes.
4. Onglet **Releases** (à droite de la page) : télécharge `CrosslineStudio-Setup.exe` et installe-le.

La version 1.0.0 déjà installée ne sait pas se mettre à jour : chaque personne doit
installer cette version **une fois** à la main. Ensuite, c'est automatique.

## Publier une nouvelle version
1. Modifie tes fichiers sur GitHub (ou envoie les nouveaux avec **Upload files**).
2. En **dernier**, ouvre `package.json`, augmente le numéro (`1.1.0` devient `1.1.1`), puis **Commit**.

Les apps installées vérifient au démarrage puis toutes les heures, téléchargent la
nouvelle version et proposent de redémarrer.

## Si ça ne marche pas
- Onglet Actions en rouge : ouvre la ligne rouge et copie le message d'erreur.
- Pas de mise à jour : le numéro de version doit être plus grand, et le dépôt public.
- Si l'onglet Actions est vide : vérifie que `.github/workflows/release.yml` est bien présent.
