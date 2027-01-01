/* ==========================================================================
   AI Smart Road Surveillance — Presentation Engine & Pipeline Animations
   ========================================================================== */

(function () {
  'use strict';

  // ========================================================================
  // 1. SLIDE NAVIGATION
  // ========================================================================
  const slides = Array.from(document.querySelectorAll('.slide'));
  const progressFill = document.getElementById('progressFill');
  const slideCounter = document.getElementById('slideCounter');
  const navDotsContainer = document.getElementById('navDots');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');

  let currentSlide = 0;

  // Build navigation dots
  slides.forEach((slide, idx) => {
    const dot = document.createElement('button');
    dot.className = 'nav-dot' + (idx === 0 ? ' active' : '');
    dot.title = `${idx + 1}. ${slide.dataset.title || 'Slide'}`;
    dot.setAttribute('aria-label', dot.title);
    dot.addEventListener('click', () => goToSlide(idx));
    navDotsContainer.appendChild(dot);
  });

  const navDots = Array.from(navDotsContainer.querySelectorAll('.nav-dot'));

  function goToSlide(index) {
    if (index < 0 || index >= slides.length) return;
    slides.forEach((s, i) => {
      s.classList.remove('active', 'prev');
      if (i < index) s.classList.add('prev');
    });
    slides[index].classList.add('active');
    currentSlide = index;

    const pct = ((currentSlide + 1) / slides.length) * 100;
    progressFill.style.width = `${pct}%`;
    slideCounter.textContent = `${String(currentSlide + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;

    navDots.forEach((d, i) => d.classList.toggle('active', i === currentSlide));
    prevBtn.disabled = currentSlide === 0;
    nextBtn.disabled = currentSlide === slides.length - 1;
  }

  prevBtn.addEventListener('click', () => goToSlide(currentSlide - 1));
  nextBtn.addEventListener('click', () => goToSlide(currentSlide + 1));

  // Plan cards jump directly to target slide
  document.querySelectorAll('.plan-card[data-goto]').forEach((card) => {
    card.addEventListener('click', () => {
      const target = Number(card.dataset.goto);
      if (!Number.isNaN(target)) goToSlide(target);
    });
  });

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
      e.preventDefault();
      goToSlide(currentSlide + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goToSlide(currentSlide - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goToSlide(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goToSlide(slides.length - 1);
    } else if (e.key.toLowerCase() === 'f') {
      toggleFullscreen();
    }
  });

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }
  fullscreenBtn.addEventListener('click', toggleFullscreen);

  goToSlide(0);

  // ========================================================================
  // 2. SLIDE 6 — INTERACTIVE USE CASE FILTER
  // ========================================================================
  const filterButtons = Array.from(document.querySelectorAll('.filter-btn[data-actor]'));
  const ucNodes = Array.from(document.querySelectorAll('#useCaseSvg .uc-node'));
  const ucLinkGroups = Array.from(document.querySelectorAll('#useCaseSvg .uc-link-group'));

  function applyActorFilter(actor) {
    filterButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.actor === actor));

    if (actor === 'all') {
      ucNodes.forEach((n) => n.classList.remove('uc-dimmed'));
      ucLinkGroups.forEach((g) => g.classList.remove('uc-dimmed'));
      return;
    }

    ucNodes.forEach((n) => {
      const actors = (n.dataset.actors || '').split(' ');
      n.classList.toggle('uc-dimmed', !actors.includes(actor));
    });

    ucLinkGroups.forEach((g) => {
      g.classList.toggle('uc-dimmed', g.dataset.actor !== actor);
    });
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyActorFilter(btn.dataset.actor));
  });

  // Also allow clicking actors directly inside SVG
  document.querySelectorAll('#useCaseSvg .actor-group').forEach((actorEl) => {
    actorEl.addEventListener('click', () => {
      const actor = actorEl.dataset.actors;
      const isAlreadyActive = document.querySelector(`.filter-btn.active`)?.dataset.actor === actor;
      applyActorFilter(isAlreadyActive ? 'all' : actor);
    });
  });

  // ========================================================================
  // 3. SLIDE 7 — ANIMATED ARCHITECTURE DATA FLOWS (SVG PACKETS)
  // ========================================================================
  const packetsLayer = document.getElementById('packetsLayer');
  const flowButtons = Array.from(document.querySelectorAll('.flow-btn[data-flow]'));
  const toggleAnimBtn = document.getElementById('toggleAnimBtn');
  const telemetryStep = document.getElementById('telemetryStep');
  const telemetryPayload = document.getElementById('telemetryPayload');
  const telemetryEvent = document.getElementById('telemetryEvent');

  const flowSpecs = [
    {
      pathId: 'path-sumo-godot',
      group: 'capture',
      color: '#38bdf8',
      nodes: ['node-sumo', 'node-godot'],
      step: '[FLUX 1/5] SUMO → Godot 4',
      payload: 'Positions véhicules & cap via HTTP/TraCI (réseau Maârif / OSM)'
    },
    {
      pathId: 'path-godot-iot',
      group: 'capture',
      color: '#38bdf8',
      nodes: ['node-godot', 'node-iot'],
      step: '[FLUX 1/5] Godot 4 → Récepteur IoT',
      payload: 'POST JPEG déclenché à 4,475 m · caméra CAM-MAARIF-01'
    },
    {
      pathId: 'path-iot-minio',
      group: 'queue',
      color: '#e11d58',
      nodes: ['node-iot', 'node-minio'],
      step: '[FLUX 2/5] Récepteur IoT → MinIO S3',
      payload: 'S3 PUT captures/CAM-MAARIF-01/evt-94f2a8c1.jpg (bucket privé)'
    },
    {
      pathId: 'path-iot-mqtt',
      group: 'queue',
      color: '#f59e0b',
      nodes: ['node-iot', 'node-mqtt'],
      step: '[FLUX 2/5] Récepteur IoT → Mosquitto MQTT',
      payload: 'MQTT Publish { event_id, camera_code, s3_key, captured_at }'
    },
    {
      pathId: 'path-mqtt-redis',
      group: 'queue',
      color: '#f59e0b',
      nodes: ['node-mqtt', 'node-redis'],
      step: '[FLUX 2/5] Mosquitto → Redis Streams',
      payload: 'Pont MQTT → XADD stream:captures (absorption des pics)'
    },
    {
      pathId: 'path-redis-ai',
      group: 'ai',
      color: '#a78bfa',
      nodes: ['node-redis', 'node-ai'],
      step: '[FLUX 3/5] Redis Streams → AI Worker',
      payload: 'XREADGROUP (jusqu’à 4 captures parallèles) + XACK / XAUTOCLAIM'
    },
    {
      pathId: 'path-minio-ai',
      group: 'ai',
      color: '#a78bfa',
      nodes: ['node-minio', 'node-ai'],
      step: '[FLUX 3/5] MinIO S3 → AI Worker',
      payload: 'Téléchargement JPEG + Inférence 4× ONNX (261,5 ms CUDA)'
    },
    {
      pathId: 'path-ai-backend',
      group: 'ai',
      color: '#00a859',
      nodes: ['node-ai', 'node-backend'],
      step: '[FLUX 4/5] AI Worker → Spring Boot',
      payload: 'POST /api/v1/internal/detections · JWT DETECTION_WRITE · 48021|ب|6'
    },
    {
      pathId: 'path-kc-backend',
      group: 'ai',
      color: '#a78bfa',
      nodes: ['node-kc', 'node-backend'],
      step: '[FLUX 4/5] Keycloak → Spring Boot',
      payload: 'Validation JWT (iss, aud=smartroad-api, SmartRoadRole)'
    },
    {
      pathId: 'path-backend-pg',
      group: 'alert',
      color: '#00a859',
      nodes: ['node-backend', 'node-pg'],
      step: '[FLUX 5/5] Spring Boot → PostgreSQL 18',
      payload: 'Déduplication event_id + Evaluation VEHICLE_MATCH + COMMIT'
    },
    {
      pathId: 'path-backend-react',
      group: 'alert',
      color: '#38bdf8',
      nodes: ['node-backend', 'node-react'],
      step: '[FLUX 5/5] Spring Boot → React 19',
      payload: 'WebSocket STOMP /topic/alerts (AFTER_COMMIT) → Alerte temps réel'
    },
    {
      pathId: 'path-minio-react',
      group: 'alert',
      color: '#e11d58',
      nodes: ['node-minio', 'node-react'],
      step: '[FLUX 5/5] MinIO S3 → React 19',
      payload: 'Affichage cliché sécurisé via URL présignée temporaire'
    }
  ];

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let activeFlowFilter = 'all';
  let animRunning = true;
  let packets = [];
  let telemetryIndex = 0;
  let lastTelemetrySwitch = 0;

  function createPackets() {
    packetsLayer.innerHTML = '';
    packets = [];

    flowSpecs.forEach((spec, idx) => {
      const pathEl = document.getElementById(spec.pathId);
      if (!pathEl) return;
      const totalLen = pathEl.getTotalLength();

      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('r', '5.5');
      circle.setAttribute('fill', spec.color);
      circle.setAttribute('stroke', '#ffffff');
      circle.setAttribute('stroke-width', '1.5');
      packetsLayer.appendChild(circle);

      packets.push({
        spec,
        pathEl,
        totalLen,
        circle,
        progress: (idx * 0.13) % 1,
        speed: 0.0055 + (idx % 3) * 0.0012
      });
    });
  }

  function updateFlowFilter(mode) {
    activeFlowFilter = mode;
    flowButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.flow === mode));

    document.querySelectorAll('#archSvg .flow-path-active').forEach((p) => {
      const match = mode === 'all' || p.dataset.group === mode;
      p.style.opacity = match ? '1' : '0.12';
    });

    const highlightedNodes = new Set();
    flowSpecs.forEach((spec) => {
      if (mode === 'all' || spec.group === mode) {
        spec.nodes.forEach((n) => highlightedNodes.add(n));
      }
    });

    document.querySelectorAll('#archSvg .arch-node').forEach((node) => {
      node.style.opacity = highlightedNodes.has(node.id) ? '1' : '0.32';
      node.classList.toggle('highlight', mode !== 'all' && highlightedNodes.has(node.id));
    });

    const firstSpec = flowSpecs.find((s) => mode === 'all' || s.group === mode);
    if (firstSpec) {
      telemetryStep.textContent = firstSpec.step;
      telemetryPayload.textContent = firstSpec.payload;
    }
  }

  flowButtons.forEach((btn) => {
    btn.addEventListener('click', () => updateFlowFilter(btn.dataset.flow));
  });

  toggleAnimBtn.addEventListener('click', () => {
    animRunning = !animRunning;
    toggleAnimBtn.textContent = animRunning ? '⏸ Pause' : '▶ Reprendre';
  });

  createPackets();
  updateFlowFilter('all');

  function animateArch(ts) {
    if (animRunning && currentSlide === 6) {
      packets.forEach((p) => {
        const visible = activeFlowFilter === 'all' || p.spec.group === activeFlowFilter;
        p.circle.style.display = visible ? 'block' : 'none';
        if (!visible) return;

        p.progress = (p.progress + p.speed) % 1;
        const pt = p.pathEl.getPointAtLength(p.progress * p.totalLen);
        p.circle.setAttribute('cx', pt.x.toFixed(1));
        p.circle.setAttribute('cy', pt.y.toFixed(1));
      });

      if (ts - lastTelemetrySwitch > 2400) {
        lastTelemetrySwitch = ts;
        const eligible = flowSpecs.filter((s) => activeFlowFilter === 'all' || s.group === activeFlowFilter);
        if (eligible.length > 0) {
          const item = eligible[telemetryIndex % eligible.length];
          telemetryStep.textContent = item.step;
          telemetryPayload.textContent = item.payload;
          telemetryIndex++;
        }
      }
    }
    requestAnimationFrame(animateArch);
  }
  requestAnimationFrame(animateArch);

  // ========================================================================
  // 4. SLIDE 8 — ANIMATED AI PIPELINE STAGES
  // ========================================================================
  const pipeStages = Array.from(document.querySelectorAll('#pipelineStages .pipe-stage'));
  const bboxVehicle = document.getElementById('bboxVehicle');
  const bboxPlate = document.getElementById('bboxPlate');
  const pipeStageStatus = document.getElementById('pipeStageStatus');

  const pipeStatusTexts = [
    'Étape 1/5 : Téléchargement JPEG depuis MinIO...',
    'Étape 2/5 : Détection véhicule YOLO11n + couleur HSV (GRIS)...',
    'Étape 3/5 : Classification Marque/Modèle (Renault)...',
    'Étape 4/5 : Détection & rectification plaque (99,92% mAP@50)...',
    'Étape 5/5 : OCR Marocain → 48021|ب|6 (confiance 0.94) !'
  ];

  let activePipeStage = 0;

  function setPipeStage(idx) {
    activePipeStage = idx % pipeStages.length;
    pipeStages.forEach((el, i) => el.classList.toggle('active-stage', i === activePipeStage));
    if (pipeStageStatus) pipeStageStatus.textContent = pipeStatusTexts[activePipeStage];
    if (bboxVehicle) bboxVehicle.setAttribute('opacity', activePipeStage >= 1 ? '1' : '0.2');
    if (bboxPlate) bboxPlate.setAttribute('opacity', activePipeStage >= 3 ? '1' : '0.15');
  }

  pipeStages.forEach((el, i) => {
    el.style.cursor = 'pointer';
    el.addEventListener('click', () => setPipeStage(i));
  });

  setInterval(() => {
    if (currentSlide === 7) {
      setPipeStage(activePipeStage + 1);
    }
  }, 2200);

  // ========================================================================
  // 5. SLIDE 11 — INTERACTIVE TEST SIMULATOR
  // ========================================================================
  const simButtons = Array.from(document.querySelectorAll('.sim-btn[data-test]'));
  const simConsole = document.getElementById('simConsole');
  const simHops = Array.from(document.querySelectorAll('#simTrace .trace-hop'));

  const testScenarios = {
    match: {
      hops: 5,
      output:
`> [AI-WORKER] POST /api/v1/internal/detections
  Authorization: Bearer <JWT role=DETECTION_WRITE>
  Payload: {
    "event_id": "evt-maarif-2026-001",
    "camera_code": "CAM-MAARIF-01",
    "matricule_brut": "48021|ب|6",
    "confiance_ocr": 0.94,
    "couleur_ia": "GRIS",
    "marque_ia": "Renault"
  }

< [SPRING-BOOT] HTTP 201 Created (42 ms)
  PlateNormalizer: "48021|ب|6" -> MATCH signalement #SIG-104 (ACTIF)
  Règle déclenchée : VEHICLE_MATCH (priorité HAUTE)
  Transaction PostgreSQL : COMMIT OK
  WebSocket STOMP /topic/alerts : [PUSHED AFTER_COMMIT]
  Statut Alerte : NEW -> En attente d'arbitrage OPERATOR`
    },
    replay: {
      hops: 4,
      output:
`> [REDIS-XAUTOCLAIM] Rejeu après coupure réseau détectée
  POST /api/v1/internal/detections
  Payload: {
    "event_id": "evt-maarif-2026-001",  <-- MÊME event_id
    "matricule_brut": "48021|ب|6"
  }

< [SPRING-BOOT] HTTP 200 OK (11 ms)
  {
    "duplicate": true,
    "detection_id": "det-8821a",
    "alert_created": false
  }
  ✔ IDEMPOTENCE VALIDÉE : 1 seule détection en base, 0 doublon d'alerte !`
    },
    mismatch: {
      hops: 5,
      output:
`> [AI-WORKER] POST /api/v1/internal/detections
  Payload: {
    "event_id": "evt-maarif-2026-002",
    "matricule_brut": "48021|ب|6",
    "couleur_ia": "ROUGE",   <-- Fiche référence : GRIS
    "marque_ia": "Peugeot"   <-- Fiche référence : Renault
  }

< [SPRING-BOOT] HTTP 201 Created (39 ms)
  Règle déclenchée : ATTRIBUTE_MISMATCH (alerte incohérence visuelle)
  Écarts signalés à l'opérateur : Couleur (GRIS ≠ ROUGE), Marque
  WebSocket STOMP /topic/alerts : [PUSHED AFTER_COMMIT]
  Statut Alerte : NEW -> Comparaison visuelle requise`
    },
    normal: {
      hops: 4,
      output:
`> [AI-WORKER] POST /api/v1/internal/detections
  Payload: {
    "event_id": "evt-maarif-2026-003",
    "camera_code": "CAM-MAARIF-01",
    "matricule_brut": "71463|ب|6",
    "confiance_ocr": 0.91
  }

< [SPRING-BOOT] HTTP 201 Created (28 ms)
  PlateNormalizer: "71463|ب|6" -> Aucun signalement actif correspondant
  Règle déclenchée : AUCUNE ALERTE
  Persistance : Détection archivée dans l'historique PostgreSQL
  WebSocket : Aucune notification intrusive envoyée`
    }
  };

  let simTimers = [];

  function runTestScenario(key) {
    simTimers.forEach(clearTimeout);
    simTimers = [];

    simButtons.forEach((b) => b.classList.toggle('active', b.dataset.test === key));
    simHops.forEach((h) => h.classList.remove('done'));

    const sc = testScenarios[key];
    if (!sc) return;

    simConsole.textContent = 'Exécution du pipeline en cours...';

    for (let i = 0; i < sc.hops; i++) {
      simTimers.push(
        setTimeout(() => {
          simHops[i]?.classList.add('done');
        }, i * 160)
      );
    }

    simTimers.push(
      setTimeout(() => {
        simConsole.textContent = sc.output;
      }, sc.hops * 160 + 80)
    );
  }

  simButtons.forEach((btn) => {
    btn.addEventListener('click', () => runTestScenario(btn.dataset.test));
  });

  // Initialize default scenario
  runTestScenario('match');
})();
