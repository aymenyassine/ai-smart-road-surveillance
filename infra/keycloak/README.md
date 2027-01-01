# Thème de connexion SmartRoad

Le thème `smartroad` personnalise l’apparence des pages de connexion Keycloak. Il utilise le thème `keycloak` comme parent et conserve les formulaires et mécanismes d’authentification de Keycloak. Le service Keycloak est géré séparément du fichier `docker-compose.yml` principal.

## Installation sur un conteneur existant

Depuis la racine du dépôt, copier le thème dans le conteneur (adapter le nom si nécessaire).

```powershell
docker cp .\infra\keycloak\themes\smartroad smartroad-keycloak:/opt/keycloak/themes/
```

Dans la console d’administration Keycloak, sélectionner le realm `smartroad`, puis **Realm settings → Themes → Login theme → smartroad**, et enregistrer. Cette opération ne change ni les clients, ni les utilisateurs, ni les rôles. Vérifier ensuite la connexion depuis SmartRoad.

La copie dans un conteneur ne survit pas à sa recréation. Si Keycloak utilise un cache de thèmes, un redémarrage planifié peut être nécessaire pour voir les nouvelles ressources.

## Installation durable

Dans la configuration qui crée le conteneur Keycloak, monter le dossier du thème en lecture seule à `/opt/keycloak/themes/smartroad`. Par exemple, si cette configuration Compose se trouve à la racine du dépôt, ajouter au service Keycloak existant.

```yaml
volumes:
  - ./infra/keycloak/themes/smartroad:/opt/keycloak/themes/smartroad:ro
```

Pour un autre emplacement du fichier Compose, adapter le chemin source. Un montage ne peut pas être ajouté à un conteneur déjà créé. Conserver sa configuration, son stockage et ses paramètres lors de sa prochaine recréation. Ne pas supprimer les volumes de données Keycloak.

## Nouveau realm et langue

Le fichier `smartroad-realm.json` sélectionne `smartroad` comme thème pour un nouveau realm et active le français par défaut ainsi que l’anglais. L’import standard ne remplace pas un realm existant. Utiliser la console d’administration pour un realm déjà créé.

La langue dépend des paramètres d’internationalisation du realm et de la langue sélectionnée par l’utilisateur. Pour un realm existant, activer l’internationalisation dans **Realm settings → Localization**, sélectionner le français et l’anglais parmi les langues prises en charge, puis définir le français comme langue par défaut et enregistrer.

Pour revenir au thème standard, sélectionner `keycloak` dans **Login theme** et enregistrer.
