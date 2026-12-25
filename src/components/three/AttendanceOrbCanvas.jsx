import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { STATUS_COLORS } from '../../utils/attendanceMath';
import { useTheme } from '../../context/ThemeContext';

const DARK_STATUS_HEX = {
  safe: '#9AC062',
  borderline: '#E2A84B',
  danger: '#E57A6E',
  unlogged: '#A5AE98',
};

function getThemeStatusHex(status, isDark) {
  if (isDark) return DARK_STATUS_HEX[status] || DARK_STATUS_HEX.unlogged;
  return STATUS_COLORS[status]?.hex || '#8E9B6E';
}

/**
 * Interactive 3D Subject Astrolabe & Orbiting Satellites.
 * Features:
 * - Outer ceramic dial ring with 12 radial tick markers & raised 75% Gold Threshold Pin
 * - Dynamic 3D progress arc with smooth morphing & status color transition
 * - Orbiting subject satellites (Terracotta warning pulse if any subject < 75%)
 * - Physics-driven drag & momentum spin via Pointer Events (desktop + mobile touch)
 * - Subject-wise Focus Mode ("All Subjects" X/Y SAFE vs Single-Subject inspection)
 */
export default function AttendanceOrbCanvas({
  percentage,
  status = 'unlogged',
  targetPercentage = 75,
  hudTopLabel = 'Subject Eligibility',
  hudMainValue = '—',
  hudSubline = null,
  satellites = [], // [{ id, code, name, status, percentage }]
  hasDangerSubject = false,
  pulseKey = 0,
  // Optional Subject Focus Selector
  showSelector = false,
  selectedSubjectId = null,
  onSelectSubject = null,
  heightClass = 'h-[225px] sm:h-[260px] md:h-[330px]',
}) {
  const { isDark } = useTheme();
  const containerRef = useRef(null);
  const stripRef = useRef(null);
  const targetStateRef = useRef({
    percentage: percentage ?? 0,
    hasData: percentage !== null && percentage !== undefined,
    colorHex: getThemeStatusHex(status, isDark),
    targetPct: targetPercentage,
    hasDangerSubject,
    satellites,
    pulseKey,
    isDark,
  });
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    targetStateRef.current = {
      percentage: percentage ?? 0,
      hasData: percentage !== null && percentage !== undefined,
      colorHex: getThemeStatusHex(status, isDark),
      targetPct: targetPercentage,
      hasDangerSubject,
      satellites,
      pulseKey,
      isDark,
    };
  }, [percentage, status, targetPercentage, hasDangerSubject, satellites, pulseKey, isDark]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return undefined;
    }

    const scene = new THREE.Scene();
    const width = container.clientWidth || 340;
    const height = container.clientHeight || 290;

    const getCameraZ = (w) => (w < 380 ? 8.1 : w < 640 ? 7.5 : 7.15);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 50);
    camera.position.set(0, 0, getCameraZ(width));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 768 ? 1.25 : 1.5));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Studio environment reflections for blown-crystal highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // Warm sunlit optical glass studio lighting
    const ambient = new THREE.AmbientLight(0xfffaf0, 1.15);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfffdf6, 2.25);
    keyLight.position.set(5, 6, 7);
    scene.add(keyLight);

    const studioRim = new THREE.DirectionalLight(0xf6ecd8, 1.35);
    studioRim.position.set(-5.5, 3, -3.5);
    scene.add(studioRim);

    const rimLight = new THREE.PointLight(0x8e9b6e, 7.5, 18);
    rimLight.position.set(-4, -2.5, 3.5);
    scene.add(rimLight);

    const astrolabeGroup = new THREE.Group();
    scene.add(astrolabeGroup);

    // 1. Outer Sculpted Blown-Crystal Optical Glass Dial Ring (single-pass physical glass)
    const dialGeo = new THREE.TorusGeometry(2.02, 0.068, 16, 64);
    const dialMat = new THREE.MeshPhysicalMaterial({
      color: isDark ? 0x22291c : 0xfbf7ee,
      transparent: true,
      opacity: isDark ? 0.62 : 0.46,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    astrolabeGroup.add(dialMesh);

    // 12 Delicate Radial Tick Markers around the Outer Dial
    const tickGeo = new THREE.BoxGeometry(0.032, 0.11, 0.04);
    const tickMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x8fb359 : 0x7e8474,
      roughness: 0.22,
      metalness: 0.55,
    });
    const tickMeshes = [];
    for (let i = 0; i < 12; i += 1) {
      const tick = new THREE.Mesh(tickGeo, tickMat);
      const ang = (i / 12) * Math.PI * 2;
      tick.position.set(Math.cos(ang) * 2.02, Math.sin(ang) * 2.02, 0.06);
      tick.rotation.z = ang + Math.PI / 2;
      astrolabeGroup.add(tick);
      tickMeshes.push(tick);
    }

    // Brushed Gold 75% Threshold Pin & Ring Accent
    const thresholdAngle =
      Math.PI / 2 - ((targetStateRef.current.targetPct || 75) / 100) * Math.PI * 2;
    const pinGroup = new THREE.Group();
    const pinStemGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.22, 16);
    const pinCapGeo = new THREE.SphereGeometry(0.082, 20, 20);
    const pinGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xc98a2e,
      emissive: 0xc98a2e,
      emissiveIntensity: 0.24,
      roughness: 0.16,
      metalness: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const pinStem = new THREE.Mesh(pinStemGeo, pinGoldMat);
    pinStem.position.y = 0.08;
    const pinCap = new THREE.Mesh(pinCapGeo, pinGoldMat);
    pinCap.position.y = 0.2;
    pinGroup.add(pinStem, pinCap);
    pinGroup.position.set(
      Math.cos(thresholdAngle) * 2.02,
      Math.sin(thresholdAngle) * 2.02,
      0.045
    );
    pinGroup.rotation.z = thresholdAngle - Math.PI / 2;
    astrolabeGroup.add(pinGroup);

    // 2. Inner Base Blown-Crystal Track Torus (wider inner opening for center lens)
    const trackGeo = new THREE.TorusGeometry(1.62, 0.15, 20, 64);
    const trackMat = new THREE.MeshPhysicalMaterial({
      color: isDark ? 0x2b3423 : 0xf7f2e8,
      transparent: true,
      opacity: isDark ? 0.56 : 0.44,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    astrolabeGroup.add(trackMesh);

    // 3. Dynamic Glossy Metallic-Glass 3D Progress Filament
    const currentColor = new THREE.Color(targetStateRef.current.colorHex);
    const desiredColor = new THREE.Color(targetStateRef.current.colorHex);
    const initialPct = targetStateRef.current.hasData
      ? Math.max(2, Math.min(100, targetStateRef.current.percentage))
      : 8;
    let progressGeo = new THREE.TorusGeometry(
      1.62,
      0.165,
      22,
      64,
      (initialPct / 100) * Math.PI * 2
    );
    const progressMat = new THREE.MeshPhysicalMaterial({
      color: currentColor,
      emissive: currentColor,
      emissiveIntensity: 0.22,
      roughness: 0.16,
      metalness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const progressMesh = new THREE.Mesh(progressGeo, progressMat);
    progressMesh.rotation.z = Math.PI / 2;
    progressMesh.scale.y = -1;
    astrolabeGroup.add(progressMesh);

    // 4. Inner Faceted Optical Crystal Core (single-pass physical glass)
    const coreGeo = new THREE.IcosahedronGeometry(0.62, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: isDark ? 0x2c3623 : 0xfaf7f0,
      emissive: currentColor,
      emissiveIntensity: isDark ? 0.24 : 0.14,
      transparent: true,
      opacity: 0.56,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    astrolabeGroup.add(coreMesh);

    // 5. Action Pulse Ring (expands when a class is marked)
    const pulseRingGeo = new THREE.TorusGeometry(1.66, 0.028, 12, 72);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0x4f5d2f,
      transparent: true,
      opacity: 0,
    });
    const pulseRingMesh = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    astrolabeGroup.add(pulseRingMesh);

    // 6. Jewel-Like Orbiting Liquid Glass Spheres (translucent outer glass + tinted luminous core)
    const satellitesGroup = new THREE.Group();
    astrolabeGroup.add(satellitesGroup);
    const satShellGeo = new THREE.SphereGeometry(0.118, 14, 14);
    const satCoreGeo = new THREE.SphereGeometry(0.066, 12, 12);
    const satShellMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.45,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    let satelliteNodes = [];

    const getSatelliteColorHex = (sat) => {
      if (sat.status && sat.status !== 'unlogged') {
        return getThemeStatusHex(sat.status, isDark);
      }
      if (sat.type === 'Tutorial') return isDark ? '#E2A84B' : '#C99542';
      if (sat.type === 'Lab') return isDark ? '#9AC062' : '#9BAE76';
      return isDark ? '#8FB359' : '#6F8245';
    };

    const syncSatellites = (satList) => {
      // Dispose previous materials
      satelliteNodes.forEach((node) => {
        satellitesGroup.remove(node.pivot);
        node.mat.dispose();
      });
      const totalSats = Math.max(1, (satList || []).length);
      satelliteNodes = (satList || []).map((sat, idx) => {
        const pivot = new THREE.Group();
        pivot.rotation.set(
          0.18 + ((idx % 3) - 1) * 0.1,
          0,
          (idx % 2 === 0 ? 1 : -1) * 0.1
        );
        const col = new THREE.Color(getSatelliteColorHex(sat));
        const mat = new THREE.MeshPhysicalMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: sat.status === 'danger' ? 0.48 : 0.26,
          roughness: 0.12,
          metalness: 0.15,
          clearcoat: 1.0,
        });
        const angle = (idx / totalSats) * Math.PI * 2;
        const radius = 2.34 + (idx % 2) * 0.1;
        const marbleGroup = new THREE.Group();
        marbleGroup.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        const coreSphere = new THREE.Mesh(satCoreGeo, mat);
        const shellSphere = new THREE.Mesh(satShellGeo, satShellMat);
        marbleGroup.add(coreSphere, shellSphere);
        pivot.add(marbleGroup);
        satellitesGroup.add(pivot);
        return {
          id: sat.id,
          type: sat.type,
          status: sat.status,
          pivot,
          sphere: marbleGroup,
          mat,
          speed: 0.28,
          phase: idx * 1.1,
        };
      });
    };

    syncSatellites(targetStateRef.current.satellites);

    // Pointer Events with physics momentum spin (desktop + mobile touch)
    const interaction = {
      isDragging: false,
      isHovered: false,
      lastX: 0,
      lastY: 0,
      rotX: 0.14,
      rotY: -0.2,
      velX: 0,
      velY: 0,
      hoverX: 0,
      hoverY: 0,
    };

    const onPointerDown = (e) => {
      interaction.isDragging = true;
      interaction.lastX = e.clientX;
      interaction.lastY = e.clientY;
      if (e.pointerType !== 'touch') {
        container.setPointerCapture?.(e.pointerId);
      }
    };

    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      interaction.hoverX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      interaction.hoverY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);

      if (interaction.isDragging) {
        const dx = e.clientX - interaction.lastX;
        const dy = e.clientY - interaction.lastY;
        interaction.lastX = e.clientX;
        interaction.lastY = e.clientY;
        interaction.velY = dx * 0.011;
        interaction.velX = dy * 0.011;
        interaction.rotY += interaction.velY;
        interaction.rotX += interaction.velX;
      }
    };

    const stopDrag = (e) => {
      interaction.isDragging = false;
      try {
        container.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if already released
      }
    };

    const onPointerEnter = () => {
      interaction.isHovered = true;
    };
    const onPointerLeave = () => {
      interaction.isHovered = false;
      interaction.isDragging = false;
      interaction.hoverX = 0;
      interaction.hoverY = 0;
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', stopDrag);
    container.addEventListener('pointercancel', stopDrag);
    container.addEventListener('pointerenter', onPointerEnter);
    container.addEventListener('pointerleave', onPointerLeave);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 340;
      const h = container.clientHeight || 290;
      camera.aspect = w / h;
      camera.position.z = getCameraZ(w);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 768 ? 1.25 : 1.5));
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let animatedPct = initialPct;
    let lastBuiltPct = initialPct;
    let lastPulseKey = targetStateRef.current.pulseKey;
    let pulseProgress = 1; // 1 = finished
    let rafId = 0;
    let isDisposed = false;
    let isInViewport = true;
    let isTabActive = typeof document !== 'undefined' ? !document.hidden : true;
    let lastRenderAt = 0;
    const clock = new THREE.Clock();
    const desiredRimColor = new THREE.Color(0x8e9b6e);
    const tempSatColor = new THREE.Color();
    const unitScaleVec = new THREE.Vector3(1, 1, 1);
    const targetScaleVec = new THREE.Vector3(1, 1, 1);

    const animate = (nowMs = performance.now()) => {
      if (isDisposed || !isInViewport || !isTabActive) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);

      const isActiveMotion =
        interaction.isDragging ||
        interaction.isHovered ||
        pulseProgress < 1 ||
        Math.hypot(interaction.velX, interaction.velY) > 0.003;
      const minIntervalMs = isActiveMotion ? 0 : 32; // ~30fps idle, 60fps active drag/pulse
      if (minIntervalMs > 0 && nowMs - lastRenderAt < minIntervalMs) {
        return;
      }
      lastRenderAt = nowMs;

      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const stateSnap = targetStateRef.current;

      // Update threshold pin if targetPercentage changed
      const tAng = Math.PI / 2 - ((stateSnap.targetPct || 75) / 100) * Math.PI * 2;
      pinGroup.position.set(Math.cos(tAng) * 2.02, Math.sin(tAng) * 2.02, 0.045);
      pinGroup.rotation.z = tAng - Math.PI / 2;

      // Trigger action pulse wave if pulseKey incremented
      if (stateSnap.pulseKey !== lastPulseKey) {
        lastPulseKey = stateSnap.pulseKey;
        pulseProgress = 0;
      }
      if (pulseProgress < 1) {
        pulseProgress = Math.min(1, pulseProgress + dt * 1.7);
        const s = 1 + pulseProgress * 0.42;
        pulseRingMesh.scale.setScalar(s);
        pulseRingMat.color.set(stateSnap.colorHex);
        pulseRingMat.opacity = (1 - pulseProgress) * 0.65;
      } else {
        pulseRingMat.opacity = 0;
      }

      // Sync satellites count & live status/type colors
      const satList = stateSnap.satellites || [];
      if (satList.length !== satelliteNodes.length) {
        syncSatellites(satList);
      } else {
        for (let i = 0; i < satList.length; i += 1) {
          const sat = satList[i];
          const node = satelliteNodes[i];
          node.status = sat.status;
          node.type = sat.type;
          tempSatColor.set(getSatelliteColorHex(sat));
          node.mat.color.lerp(tempSatColor, 0.1);
          node.mat.emissive.lerp(tempSatColor, 0.1);
          node.mat.emissiveIntensity = sat.status === 'danger' ? 0.38 : 0.18;
        }
      }

      // Animate satellites orbiting uniformly + pulsing any danger (<75%) satellite
      for (let i = 0; i < satelliteNodes.length; i += 1) {
        const node = satelliteNodes[i];
        node.pivot.rotation.y += node.speed * dt;
        if (node.status === 'danger') {
          const pulse = 1.1 + Math.sin(elapsed * 4.5 + node.phase) * 0.22;
          node.sphere.scale.setScalar(pulse);
        } else {
          node.sphere.scale.lerp(unitScaleVec, 0.1);
        }
      }

      // Morph progress arc smoothly
      const targetPct = stateSnap.hasData
        ? Math.max(2, Math.min(100, stateSnap.percentage))
        : 8;
      animatedPct += (targetPct - animatedPct) * 0.1;

      if (Math.abs(animatedPct - lastBuiltPct) >= 0.4) {
        const nextGeo = new THREE.TorusGeometry(
          1.62,
          0.165,
          22,
          64,
          (animatedPct / 100) * Math.PI * 2
        );
        progressMesh.geometry.dispose();
        progressMesh.geometry = nextGeo;
        progressGeo = nextGeo;
        lastBuiltPct = animatedPct;
      }

      // Smooth color transitions + Terracotta warning rim light when any subject < 75%
      desiredColor.set(stateSnap.colorHex);
      currentColor.lerp(desiredColor, 0.08);
      progressMat.color.copy(currentColor);
      progressMat.emissive.copy(currentColor);
      coreMat.emissive.copy(currentColor);

      desiredRimColor.set(stateSnap.hasDangerSubject ? '#B8543B' : '#8E9B6E');
      rimLight.color.lerp(desiredRimColor, 0.06);

      // Gentle scale breathe on hover + pulse bounce
      const pulseBounce = pulseProgress < 1 ? Math.sin(pulseProgress * Math.PI) * 0.045 : 0;
      const targetScale = (interaction.isHovered ? 1.04 : 1.0) + pulseBounce;
      targetScaleVec.setScalar(targetScale);
      astrolabeGroup.scale.lerp(targetScaleVec, 0.1);

      // Physics momentum spin & gentle idle pose recovery
      if (!interaction.isDragging) {
        interaction.rotY += interaction.velY;
        interaction.rotX += interaction.velX;
        interaction.velX *= 0.945;
        interaction.velY *= 0.945;
        const speedMag = Math.hypot(interaction.velX, interaction.velY);
        if (speedMag < 0.004) {
          interaction.rotX +=
            (0.14 + interaction.hoverY * 0.25 - interaction.rotX) * 0.025;
          interaction.rotY +=
            (Math.sin(elapsed * 0.55) * 0.22 + interaction.hoverX * 0.35 - interaction.rotY) *
            0.018;
        }
      }

      astrolabeGroup.rotation.x = interaction.rotX;
      astrolabeGroup.rotation.y = interaction.rotY;

      coreMesh.rotation.y = elapsed * 0.38;
      coreMesh.rotation.x = Math.sin(elapsed * 0.42) * 0.24;

      renderer.render(scene, camera);
    };

    const syncAnimationState = () => {
      const shouldRun = !isDisposed && isInViewport && isTabActive;
      if (shouldRun && !rafId) {
        clock.getDelta();
        animate();
      } else if (!shouldRun && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      isTabActive = !document.hidden;
      syncAnimationState();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let intersectionObserver = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          isInViewport = entries.some((e) => e.isIntersecting);
          syncAnimationState();
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(container);
    }

    syncAnimationState();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      intersectionObserver?.disconnect();
      resizeObserver.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', stopDrag);
      container.removeEventListener('pointercancel', stopDrag);
      container.removeEventListener('pointerenter', onPointerEnter);
      container.removeEventListener('pointerleave', onPointerLeave);

      dialGeo.dispose();
      dialMat.dispose();
      tickGeo.dispose();
      tickMat.dispose();
      pinStemGeo.dispose();
      pinCapGeo.dispose();
      pinGoldMat.dispose();
      trackGeo.dispose();
      trackMat.dispose();
      progressGeo.dispose();
      progressMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      pulseRingGeo.dispose();
      pulseRingMat.dispose();
      satShellGeo.dispose();
      satCoreGeo.dispose();
      satShellMat.dispose();
      satelliteNodes.forEach((n) => n.mat.dispose());
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();

      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isDark]);

  const statusMeta = STATUS_COLORS[status] || STATUS_COLORS.unlogged;
  const activeHex = getThemeStatusHex(status, isDark);

  const scrollStrip = (dir) => {
    if (!stripRef.current) return;
    stripRef.current.scrollBy({ left: dir * 180, behavior: 'smooth' });
  };

  const getTypeShort = (type) => {
    if (type === 'Tutorial') return 'Tut';
    if (type === 'Lab') return 'Lab';
    return 'Lec';
  };

  const getPillDotColor = (sat) => {
    if (sat.status && sat.status !== 'unlogged') {
      return getThemeStatusHex(sat.status, isDark);
    }
    if (sat.type === 'Tutorial') return isDark ? '#E2A84B' : '#B6761B';
    if (sat.type === 'Lab') return isDark ? '#8FB359' : '#3F5023';
    return isDark ? '#9AC062' : '#4F5D2F';
  };

  return (
    <div className="w-full space-y-2.5">
      <div className={`relative w-full ${heightClass} select-none overflow-hidden`}>
        <div
          ref={containerRef}
          className="w-full h-full cursor-grab active:cursor-grabbing touch-pan-y"
          aria-label="Interactive 3D Attendance Astrolabe — drag or flick to spin"
        />

        {webglFallback && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              className="w-48 h-48 rounded-full border-[14px] transition-colors duration-500"
              style={{ borderColor: activeHex }}
            />
          </div>
        )}

        {/* Center HUD Readout Badge (compact circular frosted lens above canvas z-20) */}
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center pb-3">
          <div className="glass-liquid-pill bg-[#FCF9F2]/92 max-w-[148px] text-center px-3 py-2 rounded-full shadow-[0_12px_28px_-10px_rgba(31,36,24,0.14)]">
            <p className="text-[9px] uppercase tracking-[0.12em] text-[#434A3B] font-semibold whitespace-normal leading-tight">
              {hudTopLabel}
            </p>
            <p
              className="font-mono-num text-xl sm:text-2xl font-semibold tracking-tight mt-0.5 leading-tight transition-colors duration-300"
              style={{ color: activeHex }}
            >
              {hudMainValue}
            </p>
            <div className="mt-0.5 flex items-center justify-center gap-1">
              <span
                className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: activeHex }}
              />
              <span className="text-[10px] font-medium text-[#171C11] whitespace-normal leading-tight">
                {hudSubline || `${statusMeta.label} · ${targetPercentage}%`}
              </span>
            </div>
          </div>
        </div>

        <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 max-w-[92%] truncate text-[9.5px] uppercase tracking-[0.14em] text-[#434A3B]/75">
          Drag to spin 3D Astrolabe
        </span>
      </div>

      {/* Single-Row Horizontal Carousel Subject Focus Strip with Pinned < and > Arrows */}
      {showSelector && onSelectSubject && satellites.length > 0 && (
        <div className="flex items-center gap-1.5 sm:gap-2 pt-1">
          <button
            type="button"
            onClick={() => scrollStrip(-1)}
            className="shrink-0 glass-liquid-pill w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
            title="Scroll subjects left"
            aria-label="Scroll subjects left"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div
            ref={stripRef}
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth py-1 pl-0.5 pr-6 [mask-image:linear-gradient(to_right,black_0%,black_calc(100%-26px),transparent_100%)]"
          >
            <button
              type="button"
              onClick={() => onSelectSubject(null)}
              className={`shrink-0 snap-start min-h-[36px] px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                selectedSubjectId === null
                  ? 'bg-gradient-to-br from-[#5B6B38] to-[#3A4620] text-[#FAF7F0] border-[#3A4620] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_10px_-3px_rgba(58,70,32,0.4)]'
                  : 'glass-liquid-pill text-[#3A4620] hover:border-[#4F5D2F]/60'
              }`}
            >
              <span className="sm:hidden">All</span>
              <span className="hidden sm:inline">All Subjects</span>
            </button>

            {satellites.map((sat) => {
              const active = selectedSubjectId === sat.id;
              const dotColor = getPillDotColor(sat);
              const shortType = getTypeShort(sat.type);
              const isLab = sat.type === 'Lab';
              return (
                <button
                  key={sat.id}
                  type="button"
                  data-tour="astrolabe-subject-pill"
                  onClick={() => onSelectSubject(active ? null : sat.id)}
                  className={`shrink-0 snap-start min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-mono-num font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-br from-[#5B6B38] to-[#3A4620] text-[#FAF7F0] border-[#3A4620] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_10px_-3px_rgba(58,70,32,0.4)]'
                      : 'glass-liquid-pill text-[#171C11] hover:border-[#4F5D2F]/60'
                  }`}
                  title={`Inspect ${sat.name} (${sat.type}) in 3D`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span>{sat.code}</span>
                  <span
                    className={`text-[10px] font-sans font-semibold ${
                      active
                        ? 'text-[#FAF7F0]/85'
                        : isLab
                        ? 'text-[#3F5023]'
                        : sat.type === 'Tutorial'
                        ? 'text-[#8E5B12]'
                        : 'text-[#434A3B]'
                    }`}
                  >
                    · {shortType}
                  </span>
                  {isLab && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded-full font-mono-num ${
                        active
                          ? 'bg-white/20 text-[#FAF7F0]'
                          : 'bg-[#3F5023]/12 text-[#2E3B18]'
                      }`}
                    >
                      {sat.weight || 2}h
                    </span>
                  )}
                </button>
              );
            })}

            {selectedSubjectId && (
              <button
                type="button"
                onClick={() => onSelectSubject(null)}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] font-medium text-[#434A3B] hover:text-[#171C11] cursor-pointer whitespace-nowrap"
                title="Reset to All Subjects"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollStrip(1)}
            className="shrink-0 glass-liquid-pill w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer"
            title="Scroll subjects right"
            aria-label="Scroll subjects right"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
