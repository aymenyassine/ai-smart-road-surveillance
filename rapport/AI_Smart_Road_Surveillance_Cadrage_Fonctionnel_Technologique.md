# AI Smart Road Surveillance

## Document de cadrage fonctionnel et technologique

**Version :** 1.0 --- document de préparation à la conception UML\
**Périmètre :** simulation routière virtuelle et surveillance
intelligente\
**Nature du projet :** prototype académique utilisant exclusivement des
données, véhicules, plaques et événements fictifs.

------------------------------------------------------------------------

## 1. Introduction du projet

AI Smart Road Surveillance est un système intelligent de surveillance
routière développé dans un environnement virtuel. Le projet vise à
simuler la circulation de plusieurs catégories de véhicules sur une
route en 3D, à observer leur passage au moyen de caméras virtuelles et à
analyser automatiquement les images capturées grâce à des modèles de
Deep Learning.

Le système combine une simulation 3D, un service d'intelligence
artificielle, une application backend, une base de données et une
interface de supervision. Les images issues de la simulation sont
analysées afin de détecter les véhicules, localiser leurs plaques
d'immatriculation fictives et reconnaître les caractères inscrits sur
celles-ci. Les résultats sont ensuite vérifiés par rapport aux
signalements fictifs enregistrés dans l'application.

Lorsqu'une correspondance, une incohérence ou une reconnaissance
incertaine est détectée, le système peut générer une alerte destinée à
être examinée par un opérateur.

Le projet est conçu comme une plateforme de démonstration et
d'expérimentation. Il n'est pas connecté à la police, aux autorités
publiques ou à un système réel de contrôle routier.

## 2. Problématique

La surveillance routière implique l'observation de nombreux véhicules et
l'analyse d'informations visuelles telles que les plaques
d'immatriculation et les caractéristiques des véhicules. Une
vérification manuelle de toutes les images peut être longue, répétitive
et difficile à réaliser en temps réel.

La problématique du projet est donc la suivante :

> **Comment concevoir un système de surveillance routière virtuel
> capable de simuler la circulation, de détecter automatiquement les
> véhicules et leurs plaques d'immatriculation à partir d'images, de
> comparer les informations reconnues avec une base de signalements
> fictifs et de générer des alertes exploitables par un opérateur ?**

Cette problématique se décline en plusieurs défis :

-   Créer un environnement routier virtuel réaliste et contrôlable.
-   Capturer automatiquement des images lorsque les véhicules passent
    dans les zones surveillées.
-   Détecter les véhicules et localiser leurs plaques malgré les
    variations de vitesse, de position, de distance et de conditions
    visuelles.
-   Reconnaître les caractères des plaques avec un niveau de confiance
    exploitable.
-   Comparer les résultats de l'IA avec les informations enregistrées.
-   Distinguer une correspondance, une incohérence potentielle et une
    reconnaissance incertaine.
-   Informer l'opérateur et lui permettre d'examiner les alertes.
-   Garantir une séparation claire des responsabilités et des
    permissions des utilisateurs.

## 3. Besoins fondamentaux

### 3.1 Besoins fonctionnels

Le système doit permettre de :

1.  Créer et contrôler un environnement routier virtuel.
2.  Générer automatiquement plusieurs catégories de véhicules et simuler
    leur circulation.
3.  Installer des caméras virtuelles et simuler des capteurs de passage.
4.  Capturer et transmettre des images au service d'intelligence
    artificielle.
5.  Préparer un jeu de données, annoter les images, entraîner et évaluer
    les modèles IA.
6.  Détecter les véhicules et localiser les plaques d'immatriculation.
7.  Reconnaître les caractères des plaques et identifier les
    caractéristiques visuelles disponibles.
8.  Enregistrer et gérer des véhicules recherchés fictifs.
9.  Vérifier les informations détectées par rapport aux signalements
    actifs.
10. Générer et classifier des alertes.
11. Permettre à l'opérateur d'examiner, confirmer ou rejeter les
    alertes.
12. Présenter les détections, les alertes, l'historique et les
    statistiques dans un tableau de bord.
13. Administrer les comptes, les rôles et les paramètres généraux du
    système.

### 3.2 Besoins non fonctionnels

-   **Sécurité :** authentifier les utilisateurs et contrôler l'accès
    selon leur rôle.
-   **Traçabilité :** conserver les détections, les alertes et les
    décisions des opérateurs.
-   **Modularité :** séparer la simulation, le service IA, le backend et
    le frontend.
-   **Maintenabilité :** organiser le code en modules avec des
    responsabilités distinctes.
-   **Interopérabilité :** utiliser des interfaces documentées et des
    protocoles adaptés aux échanges.
-   **Performance :** mesurer le temps d'inférence et la capacité de
    traitement des images.
-   **Fiabilité :** gérer les erreurs de communication et
    l'indisponibilité éventuelle d'un service.
-   **Évolutivité :** permettre de faire évoluer les modèles IA et les
    fonctionnalités sans reconstruire toute la plateforme.
-   **Confidentialité du périmètre :** utiliser uniquement des données
    et identifiants fictifs dans le cadre de la simulation académique.

## 4. Objectif général

Concevoir et développer une plateforme de surveillance routière
virtuelle intégrant la simulation 3D, la vision par ordinateur et le
Deep Learning afin de détecter et reconnaître automatiquement des
véhicules et leurs plaques fictives, vérifier les résultats par rapport
à une base de signalements et assister un opérateur dans le traitement
des alertes.

## 5. Objectifs spécifiques et fonctionnalités associées

Les fonctionnalités ci-dessous sont regroupées par objectif. Les
identifiants F01 à F27 sont conservés lorsqu'ils ont été définis dans le
cahier des charges de travail. Les ajouts ou précisions issus des
décisions de conception sont signalés comme tels.

### Objectif 1 --- Construire un environnement routier virtuel

**Description :** mettre en place une scène 3D représentant une route
surveillée, avec des véhicules, des caméras et des capteurs virtuels.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité          Description
  ----------------------- ----------------------- -----------------------
  F01                     Création de             Créer une route à
                          l'environnement routier plusieurs voies, les
                                                  infrastructures et les
                                                  zones de surveillance,
                                                  puis positionner les
                                                  caméras virtuelles.

  F02                     Génération automatique  Générer des voitures,
                          des véhicules           camions, bus et
                                                  véhicules utilitaires.
                                                  Chaque véhicule possède
                                                  un identifiant interne,
                                                  une plaque fictive, une
                                                  marque, un modèle, une
                                                  couleur et une
                                                  catégorie.

  F03                     Circulation automatique Faire circuler les
                                                  véhicules selon des
                                                  trajectoires,
                                                  différentes voies et
                                                  différentes vitesses.

  F04                     Gestion des scénarios   Permettre à
                          de simulation           l'utilisateur autorisé
                                                  de démarrer, mettre en
                                                  pause, reprendre et
                                                  arrêter la simulation,
                                                  de modifier le nombre
                                                  de véhicules et de
                                                  choisir un scénario
                                                  prédéfini.

  F05                     Caméras virtuelles      Observer les véhicules,
                                                  capturer
                                                  automatiquement des
                                                  images à intervalles
                                                  réguliers et
                                                  transmettre les images
                                                  au service Python.

  F06                     Simulation des capteurs Simuler le passage d'un
                          IoT                     véhicule, déclencher un
                                                  événement de capture,
                                                  identifier la caméra
                                                  concernée et
                                                  transmettre l'événement
                                                  via MQTT.
  -----------------------------------------------------------------------

**Précision de conception sur F05 :** la caméra peut observer une
séquence continue, mais le système doit privilégier l'extraction
d'images utiles à intervalles configurables ou lors d'un événement de
passage. Il n'est pas nécessaire de conserver chaque frame de la
simulation.

### Objectif 2 --- Préparer les données et développer les modèles d'intelligence artificielle

**Description :** constituer un jeu de données représentatif de la
simulation, entraîner les modèles de détection et adapter la
reconnaissance OCR aux plaques fictives.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité /        Description
                          activité                
  ----------------------- ----------------------- -----------------------
  PREP01                  Définition des classes  Définir les catégories
                                                  de véhicules et le
                                                  format des plaques
                                                  fictives.

  PREP02                  Constitution du dataset Générer des images
                                                  depuis une scène Godot
                                                  minimale et compléter
                                                  le jeu de données avec
                                                  des images adaptées au
                                                  projet.

  PREP03                  Nettoyage et annotation Éliminer les doublons
                                                  et images
                                                  inutilisables, annoter
                                                  les véhicules et les
                                                  plaques, associer les
                                                  transcriptions aux
                                                  images de plaques.

  PREP04                  Séparation des données  Créer les ensembles
                                                  Train, Validation et
                                                  Test en évitant de
                                                  répartir des captures
                                                  quasi identiques entre
                                                  les ensembles.

  PREP05                  Entraînement et         Effectuer le transfert
                          adaptation              d'apprentissage sur les
                                                  modèles de détection et
                                                  entraîner ou adapter
                                                  l'OCR selon les
                                                  résultats obtenus.

  PREP06                  Évaluation et           Évaluer les modèles sur
                          sauvegarde              des données non
                                                  utilisées pendant
                                                  l'entraînement,
                                                  analyser les erreurs et
                                                  conserver les poids et
                                                  mesures retenus.
  -----------------------------------------------------------------------

**Choix technologique discuté :** YOLOv12 est envisagé pour la
détection, en raison de ses mécanismes d'attention. Il ne doit pas être
décrit comme un Transformer pur. La variante définitive doit être
sélectionnée après des essais comparatifs sur le dataset et le matériel
disponible.

L'entraînement GPU est prévu sur une machine disposant d'un GPU NVIDIA
compatible avec CUDA. Le portable HP 255 G8 évoqué dans la conversation
utilise un processeur AMD Ryzen 5 3500U avec une partie graphique Radeon
Vega intégrée ; il ne peut donc pas exécuter l'entraînement CUDA NVIDIA
localement. Une machine distante ou un environnement cloud avec GPU
NVIDIA sera nécessaire pour cet entraînement CUDA.

### Objectif 3 --- Détecter les véhicules et reconnaître les plaques

**Description :** analyser les images capturées pour identifier les
véhicules, localiser les plaques et extraire les caractères.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité          Description
  ----------------------- ----------------------- -----------------------
  F07                     Détection automatique   Détecter et localiser
                          des véhicules           les véhicules dans les
                                                  images, identifier leur
                                                  catégorie et produire
                                                  des bounding boxes.

  F08                     Détection des plaques   Localiser les plaques
                                                  d'immatriculation et
                                                  extraire la région
                                                  correspondante.

  F09                     Reconnaissance          Utiliser un moteur OCR
                          automatique des plaques pour lire les
                                                  caractères de la
                                                  plaque.

  F10                     Identification des      Identifier les
                          caractéristiques        caractéristiques
                                                  visuelles disponibles,
                                                  telles que la marque,
                                                  le modèle, la couleur
                                                  et le type de véhicule.

  F11                     Prétraitement des       Préparer les images ou
                          images                  les régions d'intérêt
                                                  avant leur analyse,
                                                  selon les besoins des
                                                  modèles.
  -----------------------------------------------------------------------

### Objectif 4 --- Gérer les véhicules recherchés fictifs

**Description :** fournir un espace de gestion des signalements qui
alimentent le processus de vérification.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité          Description
  ----------------------- ----------------------- -----------------------
  F12                     Ajouter un véhicule     Enregistrer un
                          recherché               matricule fictif et les
                                                  informations de
                                                  référence du véhicule.

  F13                     Modifier un signalement Modifier les
                                                  informations d'un
                                                  véhicule déjà
                                                  enregistré.

  F14                     Clôturer un signalement Fermer un signalement
                                                  afin qu'il ne soit plus
                                                  considéré comme actif
                                                  dans les vérifications.

  F15                     Rechercher et consulter Rechercher par
                          les signalements        matricule et consulter
                                                  les informations et
                                                  l'état des
                                                  signalements.
  -----------------------------------------------------------------------

Informations proposées pour un signalement : matricule fictif, marque,
modèle, couleur, catégorie, image de référence, motif fictif, statut et
dates de création/mise à jour.

### Objectif 5 --- Vérifier les détections et identifier les anomalies

**Description :** comparer les informations reconnues avec les
signalements actifs afin de déterminer si un événement mérite une
alerte.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité          Description
  ----------------------- ----------------------- -----------------------
  F16                     Vérification des        Rechercher dans les
                          véhicules recherchés    signalements actifs à
                                                  partir du matricule
                                                  reconnu.

  F17                     Comparaison des         Comparer les
                          caractéristiques        caractéristiques
                                                  détectées avec les
                                                  caractéristiques de
                                                  référence lorsqu'un
                                                  signalement
                                                  correspondant est
                                                  trouvé.

  F18                     Identification des      Identifier une
                          incohérences            éventuelle différence
                                                  entre les informations
                                                  de référence et les
                                                  caractéristiques
                                                  détectées.
  -----------------------------------------------------------------------

**Règles de décision :**

-   **Aucune correspondance :** aucun signalement actif ne correspond au
    matricule reconnu.
-   **Correspondance :** le matricule correspond à un signalement actif.
-   **Correspondance avec incohérence :** le matricule correspond, mais
    une ou plusieurs caractéristiques sont différentes.
-   **Reconnaissance incertaine :** le niveau de confiance OCR est
    insuffisant pour effectuer une vérification fiable.

Une incohérence ne doit pas être présentée comme une preuve de clonage
ou de fraude. Elle constitue une anomalie potentielle nécessitant un
examen humain.

### Objectif 6 --- Générer et gérer les alertes

**Description :** produire des alertes structurées à partir des
résultats de vérification et permettre leur traitement par un opérateur.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité          Description
  ----------------------- ----------------------- -----------------------
  F19                     Génération automatique  Créer une alerte après
                          des alertes             une vérification qui
                                                  révèle un événement
                                                  nécessitant un examen.

  F20                     Classification des      Classifier les alertes
                          alertes                 selon leur type.

  F21                     Gestion du statut des   Permettre le suivi de
                          alertes                 l'état d'une alerte et
                                                  sa mise à jour par
                                                  l'opérateur.

  F22                     Notifications           Afficher
                                                  automatiquement les
                                                  nouvelles alertes dans
                                                  le dashboard.
  -----------------------------------------------------------------------

Types d'alertes retenus :

-   `VEHICLE_MATCH` : véhicule recherché détecté.
-   `ATTRIBUTE_MISMATCH` : caractéristiques incohérentes.
-   `LOW_CONFIDENCE` : reconnaissance incertaine.

Statuts d'alerte :

-   `NEW` : nouvelle alerte.
-   `UNDER_REVIEW` : en cours de vérification.
-   `CONFIRMED` : alerte confirmée dans la simulation.
-   `DISMISSED` : fausse alerte ou erreur de détection.

### Objectif 7 --- Superviser la plateforme avec un tableau de bord

**Description :** fournir aux utilisateurs autorisés une interface de
supervision, de consultation et d'analyse.

  -----------------------------------------------------------------------
  ID                      Fonctionnalité          Description
  ----------------------- ----------------------- -----------------------
  F23                     Dashboard principal     Afficher le nombre de
                                                  véhicules détectés, les
                                                  véhicules recherchés
                                                  détectés, les
                                                  incohérences, les
                                                  alertes en attente et
                                                  les caméras actives.

  F24                     Surveillance en temps   Afficher le flux de la
                          réel                    simulation, les
                                                  véhicules détectés, les
                                                  plaques reconnues et
                                                  les événements générés.

  F25                     Gestion des alertes     Permettre à l'opérateur
                                                  de consulter les
                                                  alertes, afficher les
                                                  images, comparer les
                                                  caractéristiques et
                                                  modifier le statut.

  F26                     Historique des          Conserver et consulter
                          détections              les véhicules détectés,
                                                  dates, caméras,
                                                  résultats de
                                                  reconnaissance et
                                                  alertes associées.

  F27                     Statistiques            Visualiser les
                                                  détections par période,
                                                  les véhicules
                                                  recherchés détectés, la
                                                  répartition des alertes
                                                  et les performances de
                                                  reconnaissance.
  -----------------------------------------------------------------------

### Objectif 8 --- Administrer les utilisateurs et les paramètres du système

**Description :** réserver les opérations d'administration aux
utilisateurs disposant du rôle ADMIN.

Les fonctionnalités suivantes précisent la répartition des
responsabilités décidée pendant la conversation :

-   Créer, modifier, activer et désactiver les comptes.
-   Attribuer les rôles et gérer les permissions.
-   Configurer les paramètres généraux de l'application.
-   Gérer les paramètres de fonctionnement de la simulation et les
    scénarios.
-   Consulter les journaux d'activité et les indicateurs globaux.

La gestion des matricules recherchés est confiée à un rôle distinct,
REPORT_MANAGER, et le traitement des alertes à OPERATOR.

------------------------------------------------------------------------

## 6. Acteurs et rôles

Le système comporte trois acteurs humains qui utilisent directement
l'application.

### 6.1 Administrateur --- `ADMIN`

**Mission principale :** administrer les comptes et configurer le
système.

Responsabilités :

-   S'authentifier.
-   Créer et gérer les comptes utilisateurs.
-   Attribuer les rôles.
-   Activer ou désactiver les comptes.
-   Configurer les paramètres généraux.
-   Configurer les paramètres et scénarios de simulation.
-   Consulter les informations globales et les journaux d'activité.

L'administrateur n'est pas chargé de gérer quotidiennement les
matricules recherchés ni de traiter les alertes opérationnelles.

### 6.2 Gestionnaire des signalements --- `REPORT_MANAGER`

**Mission principale :** gérer les véhicules et matricules fictifs
recherchés.

Responsabilités :

-   S'authentifier.
-   Ajouter un véhicule recherché.
-   Enregistrer le matricule et les caractéristiques de référence.
-   Ajouter une image de référence et un motif fictif.
-   Modifier un signalement.
-   Clôturer un signalement.
-   Rechercher et consulter les signalements.
-   Consulter l'historique des signalements.

Il ne peut pas administrer les comptes, modifier la configuration
générale ni confirmer ou rejeter les alertes.

### 6.3 Opérateur --- `OPERATOR`

**Mission principale :** surveiller les détections et traiter les
alertes.

Responsabilités :

-   S'authentifier.
-   Consulter la simulation et les événements.
-   Suivre les véhicules détectés et les plaques reconnues.
-   Consulter les alertes.
-   Examiner les images et les caractéristiques.
-   Confirmer une alerte.
-   Rejeter une alerte.
-   Consulter l'historique des détections et des alertes.
-   Consulter les statistiques de surveillance.

Il ne peut pas gérer les comptes, modifier les signalements ou
administrer la configuration du système.

## 7. Matrice des permissions

La matrice suivante formalise la séparation des responsabilités décidée
dans cette conversation.

  ------------------------------------------------------------------------------
  Fonction /                ADMIN          REPORT_MANAGER         OPERATOR
  permission                                                 
  ------------------ ------------------- ------------------- -------------------
  Se connecter               Oui                 Oui                 Oui

  Gérer les comptes          Oui                 Non                 Non
  utilisateurs                                               

  Attribuer les              Oui                 Non                 Non
  rôles                                                      

  Activer /                  Oui                 Non                 Non
  désactiver les                                             
  comptes                                                    

  Configurer le              Oui                 Non                 Non
  système                                                    

  Configurer les             Oui                 Non                 Non
  paramètres de                                              
  simulation                                                 

  Démarrer / mettre         Oui\*                Non                 Non
  en pause / arrêter                                         
  la simulation                                              

  Ajouter un                 Non                 Oui                 Non
  véhicule recherché                                         

  Modifier un                Non                 Oui                 Non
  signalement                                                

  Clôturer un                Non                 Oui                 Non
  signalement                                                

  Rechercher /             Non\*\*               Oui               Non\*\*
  consulter les                                              
  signalements                                               

  Consulter les              Oui                 Non                 Oui
  détections                                                 

  Consulter les              Oui                 Non                 Oui
  alertes                                                    

  Examiner les            Non\*\*\*              Non                 Oui
  images d'une                                               
  alerte                                                     

  Confirmer une              Non                 Non                 Oui
  alerte                                                     

  Rejeter une alerte         Non                 Non                 Oui

  Consulter                  Oui                 Non                 Oui
  l'historique des                                           
  détections                                                 

  Consulter les              Oui                 Non                 Oui
  statistiques                                               
  globales                                                   

  Consulter les              Oui                 Non                 Non
  journaux                                                   
  d'administration                                           
  ------------------------------------------------------------------------------

\* Le contrôle opérationnel de la simulation est réservé à
l'administrateur dans la proposition actuelle, conformément à la
responsabilité de F04.\
\*\* L'accès en lecture croisée aux signalements pour ADMIN ou OPERATOR
reste à confirmer. La matrice applique ici une séparation stricte des
rôles.\
\*\*\* L'administrateur peut consulter les indicateurs globaux, mais
l'examen opérationnel détaillé d'une alerte est réservé à OPERATOR dans
cette proposition.

**Principe de sécurité :** appliquer le moindre privilège. Chaque rôle
ne reçoit que les autorisations nécessaires à sa mission.

------------------------------------------------------------------------

## 8. Technologies par couche

Les technologies ci-dessous constituent la stack proposée à partir des
choix discutés. Les versions et variantes exactes doivent être
verrouillées dans la documentation technique avant le développement.

### 8.1 Couche simulation 3D

  -----------------------------------------------------------------------
  Technologie                         Rôle
  ----------------------------------- -----------------------------------
  Godot 4                             Création de l'environnement routier
                                      virtuel en 3D.

  GDScript                            Programmation des véhicules,
                                      trajectoires, scénarios et capteurs
                                      virtuels.

  Camera3D                            Observation et capture des images
                                      dans la scène.

  MQTT                                Transmission des événements de
                                      passage et des commandes de
                                      simulation via le broker.
  -----------------------------------------------------------------------

### 8.2 Couche Intelligence artificielle et Deep Learning

  -----------------------------------------------------------------------
  Technologie                         Rôle
  ----------------------------------- -----------------------------------
  Python 3.12                         Langage du service IA et des
                                      scripts de
                                      préparation/entraînement.

  PyTorch                             Framework de Deep Learning pour
                                      entraîner et exécuter les modèles.

  YOLOv12                             Modèle candidat pour la détection
                                      des véhicules et des plaques, avec
                                      mécanismes d'attention.

  NVIDIA CUDA                         Accélération de l'entraînement et
                                      de l'inférence sur GPU NVIDIA
                                      compatible.

  NVIDIA cuDNN                        Bibliothèque d'optimisation des
                                      opérations de Deep Learning sur GPU
                                      NVIDIA.

  OpenCV                              Prétraitement, redimensionnement,
                                      manipulation et recadrage des
                                      images.

  PaddleOCR                           Reconnaissance des caractères des
                                      plaques d'immatriculation.

  FastAPI                             Exposition des fonctions IA au
                                      moyen d'une API HTTP.

  CVAT                                Annotation des images et des
                                      bounding boxes du dataset.
  -----------------------------------------------------------------------

**Précisions importantes :**

-   YOLOv12 est retenu comme candidat à expérimenter ; il intègre des
    mécanismes d'attention, mais ne doit pas être qualifié de
    Transformer pur.
-   Deux tâches de détection distinctes sont envisagées : détection des
    véhicules et détection des plaques. Elles peuvent être réalisées
    avec deux modèles personnalisés, à confirmer par expérimentation.
-   PaddleOCR assure la reconnaissance des caractères après localisation
    et extraction de la plaque.
-   OpenCV n'est pas remplacé par un Transformer : OpenCV est une
    bibliothèque de traitement d'images, tandis que YOLO est un modèle
    de détection.
-   CUDA nécessite un GPU NVIDIA compatible. Le GPU intégré AMD Radeon
    Vega du HP 255 G8 mentionné dans la conversation ne prend pas en
    charge CUDA NVIDIA. L'entraînement CUDA devra donc être réalisé sur
    une machine NVIDIA distante ou dans un environnement cloud
    approprié.
-   Le déploiement d'inférence pourra utiliser un GPU compatible ou le
    CPU selon les ressources disponibles et les performances mesurées.

### 8.3 Couche backend métier

  -----------------------------------------------------------------------
  Technologie                         Rôle
  ----------------------------------- -----------------------------------
  Java 21                             Langage du backend.

  Spring Boot 3.5.x                   Framework de développement de
                                      l'application métier et des API.

  Spring Web                          Création des API REST.

  Spring Security                     Authentification et autorisation
                                      selon les rôles.

  JWT                                 Gestion des jetons
                                      d'authentification.

  BCrypt                              Hachage des mots de passe.

  Spring Data JPA                     Accès aux données et opérations de
                                      persistance.

  Hibernate                           Mapping objet-relationnel.

  Jakarta Bean Validation             Validation des données entrantes.

  Spring WebSocket                    Diffusion des notifications et
                                      événements en temps réel.

  Intégration MQTT pour Spring        Échange de commandes et
                                      d'événements avec Mosquitto.

  Maven                               Gestion des dépendances et
                                      construction du projet.
  -----------------------------------------------------------------------

Le backend gère les règles métier, les utilisateurs, les signalements,
les résultats de détection, les vérifications, les alertes, l'historique
et les statistiques.

### 8.4 Couche persistance et stockage

  -----------------------------------------------------------------------
  Technologie                         Rôle
  ----------------------------------- -----------------------------------
  PostgreSQL                          Stockage des utilisateurs,
                                      signalements, simulations,
                                      détections, alertes et historiques.

  Stockage de fichiers / volumes      Conservation des images capturées
  Docker                              et des images de référence.
  -----------------------------------------------------------------------

Les images volumineuses sont conservées dans le stockage de fichiers. La
base de données conserve leurs chemins ou références ainsi que les
métadonnées utiles.

### 8.5 Couche frontend

  -----------------------------------------------------------------------
  Technologie                         Rôle
  ----------------------------------- -----------------------------------
  React                               Développement de l'interface
                                      utilisateur.

  TypeScript                          Typage et fiabilité du frontend.

  Tailwind CSS                        Mise en forme et conception de
                                      l'interface.

  Recharts                            Visualisation des statistiques et
                                      indicateurs.

  Client WebSocket                    Réception des événements et alertes
                                      en temps réel.

  HTTP REST                           Consultation et modification des
                                      ressources via le backend.
  -----------------------------------------------------------------------

L'interface présente des espaces adaptés aux trois rôles :
administration, gestion des signalements et supervision opérationnelle.

### 8.6 Couche communication et infrastructure

  -----------------------------------------------------------------------
  Technologie                         Rôle
  ----------------------------------- -----------------------------------
  HTTP REST                           Communication entre React, Spring
                                      Boot et FastAPI.

  MQTT                                Transport des commandes et
                                      événements de simulation.

  Eclipse Mosquitto                   Broker MQTT.

  WebSocket                           Notifications et mises à jour en
                                      temps réel du dashboard.

  Docker                              Conteneurisation des services.

  Docker Compose                      Lancement coordonné de
                                      l'environnement local.

  Git / GitHub                        Gestion du code source et des
                                      versions.
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 9. Vue d'ensemble des échanges entre couches

Le flux nominal de traitement est le suivant :

1.  Godot génère les véhicules et simule leur circulation.
2.  Les caméras virtuelles observent les véhicules et capturent des
    images utiles.
3.  Les événements de passage peuvent être transmis via MQTT.
4.  Le service FastAPI reçoit les images à analyser.
5.  OpenCV prépare les images si nécessaire.
6.  YOLOv12 détecte les véhicules et localise les plaques.
7.  La région de la plaque est extraite et transmise à PaddleOCR.
8.  Le service IA retourne les résultats structurés et les scores de
    confiance.
9.  Spring Boot vérifie le matricule reconnu par rapport aux
    signalements actifs dans PostgreSQL.
10. Le backend compare les caractéristiques disponibles et décide si une
    alerte doit être créée.
11. Le dashboard React reçoit les événements et notifications.
12. L'opérateur examine l'alerte et confirme ou rejette celle-ci.
13. Le système conserve la décision et l'historique.

### Schéma logique simplifié

``` text
                 UTILISATEURS
       ADMIN / REPORT_MANAGER / OPERATOR
                       |
                       v
             FRONTEND REACT
             TypeScript / Tailwind
                       |
                REST / WebSocket
                       |
                       v
             BACKEND SPRING BOOT
             Java 21 / Spring Security
                  /          \
                 /            \
                v              v
          PostgreSQL       FastAPI / Python
                                |
                         OpenCV / PyTorch
                                |
                             YOLOv12
                                |
                            PaddleOCR
                                |
                         Résultats IA
                                |
                                v
                         Spring Boot

       GODOT 4  <---- MQTT ----> MOSQUITTO
          |
      Caméras et capteurs virtuels
          |
       Images envoyées au service IA
```

Ce schéma est une vue logique simplifiée. Les contrats détaillés, les
formats de messages, les endpoints et les mécanismes de reprise seront
définis dans la conception technique.

------------------------------------------------------------------------

## 10. Décisions prises et éléments à confirmer

### 10.1 Décisions prises pendant la conversation

-   Le projet est une simulation académique avec des données et
    événements fictifs.
-   Les utilisateurs principaux sont ADMIN, REPORT_MANAGER et OPERATOR.
-   ADMIN se concentre sur les comptes et les paramètres du système.
-   REPORT_MANAGER gère les matricules et véhicules recherchés.
-   OPERATOR surveille les détections et traite les alertes.
-   La stack backend repose sur Java 21 et Spring Boot 3.5.x.
-   Le service IA repose sur Python, FastAPI et PyTorch.
-   YOLOv12 est le modèle candidat discuté pour la détection, avec des
    mécanismes d'attention.
-   OpenCV reste utilisé pour le traitement des images.
-   PaddleOCR est utilisé pour la reconnaissance des caractères.
-   L'entraînement est prévu avec CUDA sur un GPU NVIDIA compatible.
-   PostgreSQL est utilisé pour les données métier.
-   React et TypeScript sont utilisés pour le frontend.
-   MQTT/Mosquitto et WebSocket assurent les communications
    événementielles et temps réel.

### 10.2 Éléments à confirmer avant la conception détaillée

1.  Variante définitive de YOLOv12 après comparaison expérimentale.
2.  Choix final entre un ou deux modèles personnalisés pour les
    véhicules et les plaques.
3.  Stratégie exacte d'adaptation ou d'entraînement de PaddleOCR.
4.  Classes de véhicules et format des plaques fictives.
5.  Seuils de confiance OCR et règles de génération des alertes.
6.  Accès en lecture des signalements pour ADMIN et OPERATOR.
7.  Possibilité de séparer la configuration des scénarios et le contrôle
    effectif de la simulation.
8.  Version exacte des dépendances et images Docker.
9.  Solution de stockage des images et politique de rétention.
10. Ressources GPU disponibles pour l'entraînement et l'inférence.

------------------------------------------------------------------------

## 11. Conclusion

AI Smart Road Surveillance est une plateforme académique modulaire qui
associe simulation 3D, vision par ordinateur, Deep Learning et
supervision métier.

La séparation des trois rôles --- ADMIN, REPORT_MANAGER et OPERATOR ---
permet de distinguer l'administration du système, la gestion des
signalements et le traitement opérationnel des alertes.

Cette documentation constitue la base fonctionnelle et technologique de
la prochaine étape : la conception UML. Les diagrammes devront traduire
ces objectifs, fonctionnalités, responsabilités, permissions et échanges
sans introduire de fonctionnalités non validées.
