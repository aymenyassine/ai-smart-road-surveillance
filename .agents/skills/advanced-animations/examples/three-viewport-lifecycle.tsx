'use client';

import { clsx, type ClassValue } from 'clsx';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from 'react';
import { twMerge } from 'tailwind-merge';
import * as THREE from 'three';

// Host projects typically import `cn` from `@/lib/utils`.
function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

type ViewportStatus = 'initializing' | 'active' | 'reduced-motion' | 'fallback';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener('change', onStoreChange);
  return () => {
    mediaQuery.removeEventListener('change', onStoreChange);
  };
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

// Conservative SSR snapshot avoids eagerly flashing a WebGL canvas before hydration.
function getReducedMotionServerSnapshot(): boolean {
  return true;
}

const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
  'envMap',
] as const;

type TextureSlotKey = (typeof MATERIAL_TEXTURE_SLOTS)[number];

function disposeMaterial(material: THREE.Material): void {
  const texturedMaterial = material as THREE.Material &
    Partial<Record<TextureSlotKey, THREE.Texture | null>>;

  for (const slot of MATERIAL_TEXTURE_SLOTS) {
    const texture = texturedMaterial[slot];
    if (texture instanceof THREE.Texture) {
      texture.dispose();
    }
  }
  material.dispose();
}

function disposeSceneResources(scene: THREE.Scene): void {
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
      object.geometry.dispose();
      const { material } = object;
      if (Array.isArray(material)) {
        for (const entry of material) {
          disposeMaterial(entry);
        }
      } else if (material instanceof THREE.Material) {
        disposeMaterial(material);
      }
    }
  });

  if (scene.environment instanceof THREE.Texture) {
    scene.environment.dispose();
  }
  if (scene.background instanceof THREE.Texture) {
    scene.background.dispose();
  }
}

export interface ThreeViewportLifecycleProps extends ComponentProps<'figure'> {
  readonly label: string;
  readonly posterSrc?: string;
  readonly posterAlt?: string;
}

export function ThreeViewportLifecycle({
  label,
  posterSrc,
  posterAlt,
  className,
  ref,
  ...props
}: ThreeViewportLifecycleProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const [runtimeState, setRuntimeState] = useState<
    'initializing' | 'active' | 'fallback'
  >('initializing');
  const [contextGeneration, setContextGeneration] = useState<number>(0);

  const status: ViewportStatus = prefersReducedMotion
    ? 'reduced-motion'
    : runtimeState;

  useEffect(() => {
    if (prefersReducedMotion) {
      return;
    }

    const container = mountRef.current;
    if (container === null) {
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setRuntimeState('fallback');
      return;
    }

    // Clamp DPR strictly to [1, 2] to protect GPU fragment fill rate on high-DPI displays.
    const updatePixelRatio = (): void => {
      const clampedDpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      renderer.setPixelRatio(clampedDpr);
    };
    updatePixelRatio();
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const canvas = renderer.domElement;
    canvas.className = 'block h-full w-full';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const initialWidth = Math.max(container.clientWidth, 1);
    const initialHeight = Math.max(container.clientHeight, 1);

    const camera = new THREE.PerspectiveCamera(
      40,
      initialWidth / initialHeight,
      0.1,
      100,
    );
    camera.position.set(0, 0.35, 4.2);

    // Restrained studio lighting + architectural matte geometry (zero neon clichés)
    const keyLight = new THREE.DirectionalLight(
      new THREE.Color().setHSL(0, 0, 1),
      1.8,
    );
    keyLight.position.set(3, 4, 5);
    const fillLight = new THREE.DirectionalLight(
      new THREE.Color().setHSL(0, 0, 0.84),
      0.6,
    );
    fillLight.position.set(-4, -2, 3);
    const ambientLight = new THREE.AmbientLight(
      new THREE.Color().setHSL(0, 0, 1),
      0.35,
    );
    scene.add(keyLight, fillLight, ambientLight);

    const solidGeometry = new THREE.IcosahedronGeometry(1.15, 1);
    const wireGeometry = solidGeometry.clone();
    const solidMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0, 0, 0.46),
      metalness: 0.25,
      roughness: 0.65,
      flatShading: true,
    });
    const wireMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setHSL(0, 0, 0.9),
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });

    const sculptureGroup = new THREE.Group();
    const solidMesh = new THREE.Mesh(solidGeometry, solidMaterial);
    const wireMesh = new THREE.Mesh(wireGeometry, wireMaterial);
    wireMesh.scale.setScalar(1.01);
    sculptureGroup.add(solidMesh, wireMesh);
    scene.add(sculptureGroup);

    renderer.setSize(initialWidth, initialHeight, false);
    setRuntimeState('active');

    let animationFrameId: number | null = null;
    let isInViewport = true;
    let isTabVisible = document.visibilityState === 'visible';
    let isContextLost = false;
    let previousTimestamp = performance.now();

    const shouldRun = (): boolean =>
      isInViewport && isTabVisible && !isContextLost;

    const stopLoop = (): void => {
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };

    const tick = (now: number): void => {
      animationFrameId = null;
      if (!shouldRun()) {
        return;
      }

      // Cap delta time so returning from a suspended tab never jumps rotation abruptly.
      const deltaSeconds = Math.min((now - previousTimestamp) / 1000, 0.05);
      previousTimestamp = now;

      sculptureGroup.rotation.y += deltaSeconds * 0.32;
      sculptureGroup.rotation.x += deltaSeconds * 0.14;
      renderer.render(scene, camera);

      animationFrameId = window.requestAnimationFrame(tick);
    };

    const syncLoop = (): void => {
      if (shouldRun()) {
        if (animationFrameId === null) {
          previousTimestamp = performance.now();
          animationFrameId = window.requestAnimationFrame(tick);
        }
      } else {
        stopLoop();
      }
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) {
        return;
      }
      const nextWidth = Math.max(Math.floor(entry.contentRect.width), 1);
      const nextHeight = Math.max(Math.floor(entry.contentRect.height), 1);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      updatePixelRatio();
      renderer.setSize(nextWidth, nextHeight, false);
      if (!shouldRun() && !isContextLost) {
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry === undefined) {
          return;
        }
        isInViewport = entry.isIntersecting;
        syncLoop();
      },
      { threshold: 0.05 },
    );
    intersectionObserver.observe(container);

    const handleVisibilityChange = (): void => {
      isTabVisible = document.visibilityState === 'visible';
      syncLoop();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleContextLost = (event: Event): void => {
      event.preventDefault();
      isContextLost = true;
      stopLoop();
      setRuntimeState('fallback');
    };

    const handleContextRestored = (): void => {
      isContextLost = false;
      setRuntimeState('initializing');
      setContextGeneration((generation) => generation + 1);
    };

    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener(
      'webglcontextrestored',
      handleContextRestored,
      false,
    );

    syncLoop();

    // Exhaustive GPU VRAM & browser listener cleanup on unmount or context regeneration.
    return () => {
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener(
        'webglcontextrestored',
        handleContextRestored,
      );

      disposeSceneResources(scene);
      renderer.renderLists.dispose();
      renderer.dispose();

      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [prefersReducedMotion, contextGeneration]);

  const showStaticFallback =
    status === 'reduced-motion' || status === 'fallback';

  return (
    <figure
      ref={ref}
      aria-label={label}
      data-slot="three-viewport"
      data-status={status}
      className={cn(
        'relative aspect-16/10 w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground',
        'shadow-[inset_0_1px_0_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]',
        className,
      )}
      {...props}
    >
      <div
        ref={mountRef}
        className={cn(
          'h-full w-full',
          showStaticFallback ? 'hidden' : 'block',
        )}
      />

      {showStaticFallback ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-muted/40 p-6 text-center">
          {posterSrc !== undefined ? (
            <img
              src={posterSrc}
              alt={posterAlt ?? label}
              className="h-full w-full object-cover"
            />
          ) : (
            <>
              <svg
                aria-hidden="true"
                viewBox="0 0 120 120"
                className="size-24 text-muted-foreground"
                fill="none"
              >
                <polygon
                  points="60,12 104,36 104,84 60,108 16,84 16,36"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M60 12V108M16 36L104 84M104 36L16 84"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeOpacity="0.45"
                />
              </svg>
              <p className="text-xs font-medium text-muted-foreground">
                {status === 'reduced-motion'
                  ? 'Static preview shown (Reduced Motion active)'
                  : 'Static preview shown (WebGL unavailable)'}
              </p>
            </>
          )}
        </div>
      ) : null}
    </figure>
  );
}
