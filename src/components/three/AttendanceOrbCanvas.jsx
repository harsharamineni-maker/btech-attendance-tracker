import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { STATUS_COLORS } from '../../utils/attendanceMath';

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
  heightClass = 'h-[250px] sm:h-[300px] md:h-[340px]',
}) {
  const containerRef = useRef(null);
  const targetStateRef = useRef({
    percentage: percentage ?? 0,
    hasData: percentage !== null && percentage !== undefined,
    colorHex: STATUS_COLORS[status]?.hex || '#8E9B6E',
    targetPct: targetPercentage,
    hasDangerSubject,
    satellites,
    pulseKey,
  });
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    targetStateRef.current = {
      percentage: percentage ?? 0,
      hasData: percentage !== null && percentage !== undefined,
      colorHex: STATUS_COLORS[status]?.hex || '#8E9B6E',
      targetPct: targetPercentage,
      hasDangerSubject,
      satellites,
      pulseKey,
    };
  }, [percentage, status, targetPercentage, hasDangerSubject, satellites, pulseKey]);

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

    const getCameraZ = (w) => (w < 380 ? 7.05 : w < 640 ? 6.6 : 6.2);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 50);
    camera.position.set(0, 0, getCameraZ(width));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Warm golden-hour studio lighting
    const ambient = new THREE.AmbientLight(0xfaf7f0, 1.35);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff7e6, 1.75);
    keyLight.position.set(4.5, 5.5, 6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x8e9b6e, 7, 16);
    rimLight.position.set(-4, -2.5, 3);
    scene.add(rimLight);

    const astrolabeGroup = new THREE.Group();
    scene.add(astrolabeGroup);

    // 1. Outer Ceramic Dial Ring (Warm Sand)
    const dialGeo = new THREE.TorusGeometry(1.88, 0.06, 20, 96);
    const dialMat = new THREE.MeshPhysicalMaterial({
      color: 0xdfd3be,
      roughness: 0.5,
      metalness: 0.05,
      clearcoat: 0.25,
    });
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    astrolabeGroup.add(dialMesh);

    // 12 Delicate Radial Tick Markers around the Outer Dial
    const tickGeo = new THREE.BoxGeometry(0.032, 0.11, 0.04);
    const tickMat = new THREE.MeshStandardMaterial({
      color: 0x8a8d80,
      roughness: 0.5,
      metalness: 0.2,
    });
    const tickMeshes = [];
    for (let i = 0; i < 12; i += 1) {
      const tick = new THREE.Mesh(tickGeo, tickMat);
      const ang = (i / 12) * Math.PI * 2;
      tick.position.set(Math.cos(ang) * 1.88, Math.sin(ang) * 1.88, 0.055);
      tick.rotation.z = ang + Math.PI / 2;
      astrolabeGroup.add(tick);
      tickMeshes.push(tick);
    }

    // Raised 75% Threshold Pin in Metallic Warm Gold/Ochre
    const thresholdAngle =
      Math.PI / 2 - ((targetStateRef.current.targetPct || 75) / 100) * Math.PI * 2;
    const pinGroup = new THREE.Group();
    const pinStemGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.22, 16);
    const pinCapGeo = new THREE.SphereGeometry(0.075, 20, 20);
    const pinGoldMat = new THREE.MeshStandardMaterial({
      color: 0xc98a2e,
      emissive: 0xc98a2e,
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.72,
    });
    const pinStem = new THREE.Mesh(pinStemGeo, pinGoldMat);
    pinStem.position.y = 0.08;
    const pinCap = new THREE.Mesh(pinCapGeo, pinGoldMat);
    pinCap.position.y = 0.2;
    pinGroup.add(pinStem, pinCap);
    pinGroup.position.set(
      Math.cos(thresholdAngle) * 1.88,
      Math.sin(thresholdAngle) * 1.88,
      0.04
    );
    pinGroup.rotation.z = thresholdAngle - Math.PI / 2;
    astrolabeGroup.add(pinGroup);

    // 2. Inner Base Track Torus (Soft Cream/Sand)
    const trackGeo = new THREE.TorusGeometry(1.48, 0.17, 28, 96);
    const trackMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6dcc8,
      roughness: 0.58,
      metalness: 0.05,
      clearcoat: 0.2,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    astrolabeGroup.add(trackMesh);

    // 3. Dynamic 3D Progress Arc
    const currentColor = new THREE.Color(targetStateRef.current.colorHex);
    const desiredColor = new THREE.Color(targetStateRef.current.colorHex);
    const initialPct = targetStateRef.current.hasData
      ? Math.max(2, Math.min(100, targetStateRef.current.percentage))
      : 8;
    let progressGeo = new THREE.TorusGeometry(
      1.48,
      0.21,
      32,
      96,
      (initialPct / 100) * Math.PI * 2
    );
    const progressMat = new THREE.MeshPhysicalMaterial({
      color: currentColor,
      emissive: currentColor,
      emissiveIntensity: 0.18,
      roughness: 0.34,
      metalness: 0.2,
      clearcoat: 0.4,
    });
    const progressMesh = new THREE.Mesh(progressGeo, progressMat);
    progressMesh.rotation.z = Math.PI / 2;
    progressMesh.scale.y = -1;
    astrolabeGroup.add(progressMesh);

    // 4. Inner Sculptural Ceramic Core
    const coreGeo = new THREE.IcosahedronGeometry(0.68, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xfaf7f0,
      emissive: currentColor,
      emissiveIntensity: 0.12,
      roughness: 0.38,
      metalness: 0.08,
      clearcoat: 0.45,
      clearcoatRoughness: 0.35,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    astrolabeGroup.add(coreMesh);

    // 5. Action Pulse Ring (expands when a class is marked)
    const pulseRingGeo = new THREE.TorusGeometry(1.52, 0.03, 12, 72);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0x4f5d2f,
      transparent: true,
      opacity: 0,
    });
    const pulseRingMesh = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    astrolabeGroup.add(pulseRingMesh);

    // 6. Orbiting Subject Satellites Group
    const satellitesGroup = new THREE.Group();
    astrolabeGroup.add(satellitesGroup);
    const satSharedGeo = new THREE.SphereGeometry(0.11, 20, 20);
    let satelliteNodes = [];

    const syncSatellites = (satList) => {
      // Dispose previous materials
      satelliteNodes.forEach((node) => {
        satellitesGroup.remove(node.pivot);
        node.mat.dispose();
      });
      satelliteNodes = (satList || []).map((sat, idx) => {
        const pivot = new THREE.Group();
        pivot.rotation.set(
          0.38 + (idx % 3) * 0.26,
          (idx / Math.max(1, satList.length)) * Math.PI * 2,
          0.18 * (idx % 2 === 0 ? 1 : -1)
        );
        const col = new THREE.Color(STATUS_COLORS[sat.status]?.hex || '#8E9B6E');
        const mat = new THREE.MeshPhysicalMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: sat.status === 'danger' ? 0.35 : 0.14,
          roughness: 0.32,
          metalness: 0.18,
          clearcoat: 0.4,
        });
        const sphere = new THREE.Mesh(satSharedGeo, mat);
        sphere.position.set(2.02 + (idx % 2) * 0.14, 0, 0);
        pivot.add(sphere);
        satellitesGroup.add(pivot);
        return {
          id: sat.id,
          status: sat.status,
          pivot,
          sphere,
          mat,
          speed: 0.35 + (idx % 3) * 0.12,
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
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let animatedPct = initialPct;
    let lastBuiltPct = initialPct;
    let lastPulseKey = targetStateRef.current.pulseKey;
    let pulseProgress = 1; // 1 = finished
    let rafId = 0;
    const clock = new THREE.Clock();
    const desiredRimColor = new THREE.Color(0x8e9b6e);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const stateSnap = targetStateRef.current;

      // Update threshold pin if targetPercentage changed
      const tAng = Math.PI / 2 - ((stateSnap.targetPct || 75) / 100) * Math.PI * 2;
      pinGroup.position.set(Math.cos(tAng) * 1.88, Math.sin(tAng) * 1.88, 0.04);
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

      // Sync satellites count & live status colors
      const satList = stateSnap.satellites || [];
      if (satList.length !== satelliteNodes.length) {
        syncSatellites(satList);
      } else {
        for (let i = 0; i < satList.length; i += 1) {
          const sat = satList[i];
          const node = satelliteNodes[i];
          node.status = sat.status;
          const targetCol = new THREE.Color(STATUS_COLORS[sat.status]?.hex || '#8E9B6E');
          node.mat.color.lerp(targetCol, 0.1);
          node.mat.emissive.lerp(targetCol, 0.1);
          node.mat.emissiveIntensity = sat.status === 'danger' ? 0.35 : 0.14;
        }
      }

      // Animate satellites orbiting + pulsing any danger (<75%) satellite
      for (let i = 0; i < satelliteNodes.length; i += 1) {
        const node = satelliteNodes[i];
        node.pivot.rotation.y += node.speed * dt;
        if (node.status === 'danger') {
          const pulse = 1.1 + Math.sin(elapsed * 4.5 + node.phase) * 0.22;
          node.sphere.scale.setScalar(pulse);
        } else {
          node.sphere.scale.lerp(new THREE.Vector3(1, 1, 1), 0.1);
        }
      }

      // Morph progress arc smoothly
      const targetPct = stateSnap.hasData
        ? Math.max(2, Math.min(100, stateSnap.percentage))
        : 8;
      animatedPct += (targetPct - animatedPct) * 0.1;

      if (Math.abs(animatedPct - lastBuiltPct) >= 0.4) {
        const nextGeo = new THREE.TorusGeometry(
          1.48,
          0.21,
          32,
          96,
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
      astrolabeGroup.scale.lerp(
        new THREE.Vector3(targetScale, targetScale, targetScale),
        0.1
      );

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

    animate();

    return () => {
      cancelAnimationFrame(rafId);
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
      satSharedGeo.dispose();
      satelliteNodes.forEach((n) => n.mat.dispose());
      renderer.dispose();

      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const statusMeta = STATUS_COLORS[status] || STATUS_COLORS.unlogged;

  const cycleSubject = (dir) => {
    if (!onSelectSubject || satellites.length === 0) return;
    if (!selectedSubjectId) {
      onSelectSubject(dir > 0 ? satellites[0].id : satellites[satellites.length - 1].id);
      return;
    }
    const idx = satellites.findIndex((s) => s.id === selectedSubjectId);
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= satellites.length) {
      onSelectSubject(null);
    } else {
      onSelectSubject(satellites[nextIdx].id);
    }
  };

  return (
    <div className="w-full space-y-2.5">
      <div className={`relative w-full ${heightClass} select-none`}>
        <div
          ref={containerRef}
          className="w-full h-full cursor-grab active:cursor-grabbing touch-pan-y"
          title="Drag or flick to spin the 3D Attendance Astrolabe"
        />

        {webglFallback && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              className="w-48 h-48 rounded-full border-[14px] transition-colors duration-500"
              style={{ borderColor: statusMeta.hex }}
            />
          </div>
        )}

        {/* Center HUD Readout Badge */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-[#FAF7F0]/90 backdrop-blur-md border border-[#E4DAC7] shadow-sm text-center max-w-[210px]">
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#5C6152] font-semibold truncate">
              {hudTopLabel}
            </p>
            <p
              className="font-mono-num text-2xl sm:text-3xl font-semibold tracking-tight mt-0.5 transition-colors duration-300"
              style={{ color: statusMeta.hex }}
            >
              {hudMainValue}
            </p>
            <div className="mt-1 flex items-center justify-center gap-1.5">
              <span
                className="inline-block w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: statusMeta.hex }}
              />
              <span className="text-[11px] font-medium text-[#1F2418] truncate max-w-[175px]">
                {hudSubline || `${statusMeta.label} · ${targetPercentage}% min`}
              </span>
            </div>
          </div>
        </div>

        <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] uppercase tracking-[0.15em] text-[#5C6152]/80">
          Flick or Drag 3D Astrolabe
        </span>
      </div>

      {/* Subject-Wise 3D Focus Selector (horizontally scrollable on mobile) */}
      {showSelector && onSelectSubject && satellites.length > 0 && (
        <div className="flex items-center justify-start sm:justify-center sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar snap-x px-1 pt-1">
          <button
            type="button"
            onClick={() => cycleSubject(-1)}
            className="hidden sm:inline-flex p-1.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer shrink-0"
            title="Previous subject"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectSubject(null)}
            className={`shrink-0 snap-start px-3 py-1.5 sm:py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              selectedSubjectId === null
                ? 'bg-[#4F5D2F] text-[#FAF7F0] border-[#3A4620]'
                : 'bg-[#F4EFE6] text-[#3A4620] border-[#E4DAC7] hover:border-[#4F5D2F]'
            }`}
          >
            All Subjects
          </button>

          {satellites.map((sat) => {
            const active = selectedSubjectId === sat.id;
            const dotColor = STATUS_COLORS[sat.status]?.hex || '#8E9B6E';
            return (
              <button
                key={sat.id}
                type="button"
                onClick={() => onSelectSubject(active ? null : sat.id)}
                className={`shrink-0 snap-start inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-1 rounded-full text-[11px] font-mono-num font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#3A4620] text-[#FAF7F0] border-[#3A4620]'
                    : 'bg-[#FAF7F0] text-[#1F2418] border-[#E4DAC7] hover:border-[#4F5D2F]'
                }`}
                title={`Inspect ${sat.name} in 3D`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor }}
                />
                <span>{sat.code}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => cycleSubject(1)}
            className="hidden sm:inline-flex p-1.5 rounded-full bg-[#F4EFE6] border border-[#E4DAC7] text-[#3A4620] hover:border-[#4F5D2F] cursor-pointer shrink-0"
            title="Next subject"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {selectedSubjectId && (
            <button
              type="button"
              onClick={() => onSelectSubject(null)}
              className="shrink-0 snap-start inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-full text-[10px] font-medium text-[#5C6152] hover:text-[#1F2418] cursor-pointer whitespace-nowrap"
              title="Reset to All Subjects"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
