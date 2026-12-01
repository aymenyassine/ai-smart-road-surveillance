# Caméras et capteurs du carrefour

Depuis la racine du PFA, lancer `docker compose -f iot/compose.yaml up -d --build`, puis démarrer le projet Godot `env/godot/simple_godot_car_simulation` avec F5.

Les postes north et west surveillent les deux sens sur les branches nord et ouest. À chaque entrée d'une voiture dans la zone, Godot capture un JPEG de 1280 × 720 depuis la caméra locale. La caméra principale conserve la vue d'ensemble. Chaque passage a un identifiant aléatoire et une heure UTC. Le numéro synthétique du véhicule reste indépendant de la mesure.

Le récepteur FastAPI écoute sur `http://127.0.0.1:8017`. Godot utilise `POST /api/v1/detect` avec le corps JPEG et les en-têtes X-Event-ID, X-Camera-ID, X-Sensor-ID et X-Captured-At. La variable SMARTROAD_CAPTURE_URL permet de changer l'adresse de destination. Le code HTTP 202 confirme le stockage du passage dans SQLite. Les 50 derniers passages et le chemin de chaque JPEG sont disponibles sur `GET /api/v1/passages`.

Après stockage, le relais publie les métadonnées sur `smartroad/passages` en MQTT QoS 1, via Mosquitto sur le port local 1883. Un consommateur doit dédupliquer par event_id et résoudre image_path sur le récepteur. Pour observer les prochains messages dans un terminal :

```bash
docker compose -f iot/compose.yaml exec mqtt mosquitto_sub -t smartroad/passages -q 1 -v
```

Les captures acceptées et les publications en attente survivent au redémarrage du récepteur dans le volume Docker captures. En cas de coupure HTTP, la simulation réessaie et conserve jusqu'à 128 captures en mémoire jusqu'à sa fermeture. Utiliser `docker compose -f iot/compose.yaml stop` pour arrêter les services.
