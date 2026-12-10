import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * Interactive Ceramic & Frosted Glass 3D Sculpture Field.
 * Features cursor magnetic repulsion, scroll-linked depth parallax,
 * sunlit dust particles, and click impulse ripples.
 */
export default function AmbientHeroCanvas({ className = '', intensity = 1 }) {
  const containerRef = useRef(null);
  const [webglUnsupported, setWebglUnsupported] = useState(false);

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
      setWebglUnsupported(true);
      return undefined;
    }

    const scene = new THREE.Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0, 12.5);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Golden-hour warm studio lighting
    const ambientLight = new THREE.AmbientLight(0xfaf7f0, 1.35);
    scene.add(ambientLight);

    const sunKey = new THREE.DirectionalLight(0xfff4df, 1.55);
    sunKey.position.set(7, 8, 9);
    scene.add(sunKey);

    const sageRim = new THREE.DirectionalLight(0x8e9b6e, 0.85);
    sageRim.position.set(-7, -4, 5);
    scene.add(sageRim);

    const warmFill = new THREE.PointLight(0xf6ead6, 6, 26);
    warmFill.position.set(0, 2, 7);
    scene.add(warmFill);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const geometries = [];
    const materials = [];
    const sculptures = [];

    const oliveCeramic = new THREE.MeshPhysicalMaterial({
      color: 0x4f5d2f,
      roughness: 0.48,
      metalness: 0.06,
      clearcoat: 0.35,
      clearcoatRoughness: 0.4,
    });
    const sageCeramic = new THREE.MeshPhysicalMaterial({
      color: 0x8e9b6e,
      roughness: 0.46,
      metalness: 0.05,
      clearcoat: 0.3,
      clearcoatRoughness: 0.45,
    });
    const creamCeramic = new THREE.MeshPhysicalMaterial({
      color: 0xfaf7f0,
      roughness: 0.45,
      metalness: 0.04,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
    });
    const sandCeramic = new THREE.MeshPhysicalMaterial({
      color: 0xdfd3be,
      roughness: 0.56,
      metalness: 0.04,
      clearcoat: 0.2,
    });
    const frostedGlass = new THREE.MeshPhysicalMaterial({
      color: 0xfaf7f0,
      roughness: 0.24,
      metalness: 0.02,
      transmission: 0.35,
      transparent: true,
      opacity: 0.78,
    });
    materials.push(oliveCeramic, sageCeramic, creamCeramic, sandCeramic, frostedGlass);

    // 1. Olive ceramic sculptural torus knot
    const knotGeo = new THREE.TorusKnotGeometry(1.12, 0.31, 96, 20);
    geometries.push(knotGeo);
    const knotMesh = new THREE.Mesh(knotGeo, oliveCeramic);
    knotMesh.position.set(4.7, 1.3, -1.2);
    knotMesh.scale.setScalar(0.84 * intensity);
    rootGroup.add(knotMesh);
    sculptures.push({
      mesh: knotMesh,
      basePos: knotMesh.position.clone(),
      baseScale: 0.84 * intensity,
      offset: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      speed: 0.46,
      amp: 0.25,
      rotSpeed: { x: 0.08, y: 0.12, z: 0.04 },
      depthSpeed: 0.36,
      phase: 0.3,
    });

    // 2. Frosted glass & sage concentric rings
    const ringGeo = new THREE.TorusGeometry(0.98, 0.22, 24, 64);
    geometries.push(ringGeo);
    const sageRing = new THREE.Mesh(ringGeo, sageCeramic);
    sageRing.position.set(-4.8, -0.9, -1.0);
    sageRing.rotation.set(0.6, 0.4, 0.2);
    sageRing.scale.setScalar(0.9 * intensity);
    rootGroup.add(sageRing);
    sculptures.push({
      mesh: sageRing,
      basePos: sageRing.position.clone(),
      baseScale: 0.9 * intensity,
      offset: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      speed: 0.54,
      amp: 0.22,
      rotSpeed: { x: -0.06, y: 0.1, z: 0.05 },
      depthSpeed: 0.42,
      phase: 1.4,
    });

    const haloGeo = new THREE.TorusGeometry(1.26, 0.06, 18, 64);
    geometries.push(haloGeo);
    const glassHalo = new THREE.Mesh(haloGeo, frostedGlass);
    glassHalo.position.set(-4.8, -0.9, -0.7);
    glassHalo.rotation.set(-0.4, 0.8, 0.3);
    glassHalo.scale.setScalar(0.9 * intensity);
    rootGroup.add(glassHalo);
    sculptures.push({
      mesh: glassHalo,
      basePos: glassHalo.position.clone(),
      baseScale: 0.9 * intensity,
      offset: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      speed: 0.54,
      amp: 0.22,
      rotSpeed: { x: 0.08, y: -0.07, z: 0.04 },
      depthSpeed: 0.48,
      phase: 1.4,
    });

    // 3. Matte ceramic spheres across depth layers
    const sphereGeo = new THREE.SphereGeometry(0.6, 32, 32);
    geometries.push(sphereGeo);
    const sphereConfigs = [
      { pos: [-3.4, 2.2, -2.4], scale: 0.85, mat: creamCeramic, phase: 0.8, depth: 0.22 },
      { pos: [2.9, -2.0, -1.9], scale: 0.68, mat: sageCeramic, phase: 2.3, depth: 0.3 },
      { pos: [-0.8, 2.6, -3.2], scale: 0.52, mat: oliveCeramic, phase: 3.1, depth: 0.16 },
      { pos: [1.4, 2.4, -2.8], scale: 0.45, mat: sandCeramic, phase: 4.2, depth: 0.19 },
    ];
    sphereConfigs.forEach((cfg) => {
      const m = new THREE.Mesh(sphereGeo, cfg.mat);
      m.position.set(...cfg.pos);
      const sc = cfg.scale * intensity;
      m.scale.setScalar(sc);
      rootGroup.add(m);
      sculptures.push({
        mesh: m,
        basePos: m.position.clone(),
        baseScale: sc,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        speed: 0.6,
        amp: 0.2,
        rotSpeed: { x: 0.03, y: 0.05, z: 0.02 },
        depthSpeed: cfg.depth,
        phase: cfg.phase,
      });
    });

    // 4. Frosted floating glass tiles
    const tileGeo = new THREE.BoxGeometry(1.45, 0.92, 0.1);
    geometries.push(tileGeo);
    const tileConfigs = [
      { pos: [-5.3, 1.0, -1.8], rot: [0.3, 0.5, -0.2], phase: 1.1, depth: 0.34 },
      { pos: [5.1, -1.7, -2.2], rot: [-0.25, -0.4, 0.3], phase: 2.7, depth: 0.28 },
    ];
    tileConfigs.forEach((cfg) => {
      const tile = new THREE.Mesh(tileGeo, frostedGlass);
      tile.position.set(...cfg.pos);
      tile.rotation.set(...cfg.rot);
      tile.scale.setScalar(intensity);
      rootGroup.add(tile);
      sculptures.push({
        mesh: tile,
        basePos: tile.position.clone(),
        baseScale: intensity,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        speed: 0.44,
        amp: 0.18,
        rotSpeed: { x: 0.04, y: -0.05, z: 0.03 },
        depthSpeed: cfg.depth,
        phase: cfg.phase,
      });
    });

    // 5. Warm sunlit dust particles
    const dustCount = 70;
    const dustBase = new Float32Array(dustCount * 3);
    const dustPos = new Float32Array(dustCount * 3);
    const dustPhases = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
      const x = (Math.random() - 0.5) * 16;
      const y = (Math.random() - 0.5) * 10;
      const z = (Math.random() - 0.5) * 5 - 1.5;
      dustBase[i * 3] = x;
      dustBase[i * 3 + 1] = y;
      dustBase[i * 3 + 2] = z;
      dustPos[i * 3] = x;
      dustPos[i * 3 + 1] = y;
      dustPos[i * 3 + 2] = z;
      dustPhases[i] = Math.random() * Math.PI * 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    geometries.push(dustGeo);

    const dustMat = new THREE.PointsMaterial({
      color: 0xc98a2e,
      size: 0.06,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    materials.push(dustMat);
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    rootGroup.add(dustPoints);

    // Interactive state: pointer magnetism, scroll parallax, click ripple
    const pointer = { nx: 0, ny: 0, targetNx: 0, targetNy: 0, active: false };
    const scrollState = { current: window.scrollY || 0, target: window.scrollY || 0 };
    const ripples = [];

    const handlePointerMove = (e) => {
      pointer.targetNx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.targetNy = -(e.clientY / window.innerHeight) * 2 + 1;
      pointer.active = true;
    };
    const handleScroll = () => {
      scrollState.target = window.scrollY || 0;
    };
    const handleBackgroundClick = (e) => {
      // Trigger gentle kinetic ripple when clicking open background / non-button areas
      if (e.target?.closest?.('button, a, input, select, textarea, [role="button"]')) return;
      const wx = ((e.clientX / window.innerWidth) * 2 - 1) * 6.5;
      const wy = (-((e.clientY / window.innerHeight) * 2 - 1)) * 3.8;
      ripples.push({ x: wx, y: wy, start: performance.now() });
      if (ripples.length > 4) ripples.shift();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pointerdown', handleBackgroundClick, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const cursorWorld = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const nowMs = performance.now();

      pointer.nx += (pointer.targetNx - pointer.nx) * 0.06;
      pointer.ny += (pointer.targetNy - pointer.ny) * 0.06;
      scrollState.current += (scrollState.target - scrollState.current) * 0.07;

      cursorWorld.set(pointer.nx * 6.4, pointer.ny * 3.8, 0);

      // Subtle global camera tilt
      rootGroup.rotation.y = pointer.nx * 0.1;
      rootGroup.rotation.x = -pointer.y * 0.06 || -pointer.ny * 0.06;

      // Prune expired ripples
      while (ripples.length > 0 && nowMs - ripples[0].start > 1500) {
        ripples.shift();
      }

      const scrollShift = Math.min(4.5, scrollState.current * 0.0035);

      for (let i = 0; i < sculptures.length; i += 1) {
        const s = sculptures[i];
        const idleX = Math.cos(elapsed * (s.speed * 0.7) + s.phase) * (s.amp * 0.45);
        const idleY = Math.sin(elapsed * s.speed + s.phase) * s.amp;
        const scrollYOffset = scrollShift * s.depthSpeed;

        const targetOffset = new THREE.Vector3(0, 0, 0);

        // Cursor repulsion / magnetism
        if (pointer.active) {
          const dx = s.basePos.x + idleX - cursorWorld.x;
          const dy = s.basePos.y + idleY - cursorWorld.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4.2 && dist > 0.001) {
            const strength = (1 - dist / 4.2) * 0.85;
            targetOffset.x += (dx / dist) * strength;
            targetOffset.y += (dy / dist) * strength;
            targetOffset.z += strength * 0.35;
          }
        }

        // Click impulse ripples
        let rippleScaleBoost = 0;
        for (let r = 0; r < ripples.length; r += 1) {
          const rip = ripples[r];
          const ageSec = (nowMs - rip.start) / 1000;
          const waveRadius = ageSec * 6.5;
          const dx = s.basePos.x - rip.x;
          const dy = s.basePos.y - rip.y;
          const dist = Math.hypot(dx, dy);
          const band = Math.exp(-Math.pow(dist - waveRadius, 2) / 1.4) * Math.max(0, 1 - ageSec / 1.4);
          if (band > 0.01 && dist > 0.001) {
            targetOffset.x += (dx / dist) * band * 0.75;
            targetOffset.y += (dy / dist) * band * 0.75;
            targetOffset.z += band * 0.5;
            rippleScaleBoost += band * 0.1;
          }
        }

        s.offset.lerp(targetOffset, 0.08);

        s.mesh.position.set(
          s.basePos.x + idleX + s.offset.x,
          s.basePos.y + idleY + s.offset.y + scrollYOffset,
          s.basePos.z + s.offset.z
        );

        const nextScale = s.baseScale * (1 + rippleScaleBoost);
        s.mesh.scale.lerp(new THREE.Vector3(nextScale, nextScale, nextScale), 0.15);

        s.mesh.rotation.x += s.rotSpeed.x * 0.008;
        s.mesh.rotation.y += s.rotSpeed.y * 0.008 + pointer.nx * 0.0015;
        s.mesh.rotation.z += s.rotSpeed.z * 0.008;
      }

      // Animate sunlit dust motes with gentle drift & ripple shimmer
      const posAttr = dustGeo.getAttribute('position');
      for (let i = 0; i < dustCount; i += 1) {
        const bx = dustBase[i * 3];
        const by = dustBase[i * 3 + 1];
        const bz = dustBase[i * 3 + 2];
        const ph = dustPhases[i];
        let x = bx + Math.sin(elapsed * 0.35 + ph) * 0.25;
        let y = by + Math.cos(elapsed * 0.4 + ph) * 0.22 + scrollShift * 0.15;
        for (let r = 0; r < ripples.length; r += 1) {
          const rip = ripples[r];
          const ageSec = (nowMs - rip.start) / 1000;
          const waveRadius = ageSec * 6.5;
          const dist = Math.hypot(bx - rip.x, by - rip.y);
          const band = Math.exp(-Math.pow(dist - waveRadius, 2) / 1.1) * Math.max(0, 1 - ageSec / 1.4);
          if (band > 0.01 && dist > 0.001) {
            x += ((bx - rip.x) / dist) * band * 0.45;
            y += ((by - rip.y) / dist) * band * 0.45;
          }
        }
        posAttr.setXYZ(i, x, y, bz);
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pointerdown', handleBackgroundClick);
      resizeObserver.disconnect();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [intensity]);

  if (webglUnsupported) {
    return (
      <div
        className={`pointer-events-none bg-gradient-to-br from-[#FAF7F0]/70 via-[#F4EFE6]/30 to-[#8E9B6E]/10 ${className}`}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className={`pointer-events-none overflow-hidden ${className}`}
      aria-hidden="true"
    />
  );
}
