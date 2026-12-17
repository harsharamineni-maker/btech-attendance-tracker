import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useTheme } from '../../context/ThemeContext';

/**
 * Studio-Lit 3D Sculpted Liquid Glass Backdrop.
 * Uses PMREMGenerator + RoomEnvironment for realistic curved studio reflections,
 * slow vertex-morphing liquid glass droplets, and a fluid TorusKnot ribbon.
 */
export default function AmbientHeroCanvas({
  className = '',
  intensity = 1,
  disabled = false,
}) {
  const { isDark } = useTheme();
  const containerRef = useRef(null);
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  const [isTouchOrTablet, setIsTouchOrTablet] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.innerWidth < 1024 ||
      Boolean(window.matchMedia?.('(pointer: coarse)')?.matches)
    );
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const checkViewport = () => {
      setIsTouchOrTablet(
        window.innerWidth < 1024 ||
          Boolean(window.matchMedia?.('(pointer: coarse)')?.matches)
      );
    };
    window.addEventListener('resize', checkViewport, { passive: true });
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  useEffect(() => {
    if (disabled || isTouchOrTablet) return undefined;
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
    const isMobileViewport = width < 768;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0, 12.8);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Studio environment map reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // Warm studio directional & rim lighting
    const ambientLight = new THREE.AmbientLight(isDark ? 0x26301d : 0xfffaf0, isDark ? 0.9 : 1.15);
    scene.add(ambientLight);

    const sunKey = new THREE.DirectionalLight(isDark ? 0xf2ece0 : 0xfffcf4, isDark ? 1.55 : 2.2);
    sunKey.position.set(7, 9, 10);
    scene.add(sunKey);

    const sageRim = new THREE.DirectionalLight(isDark ? 0x8fb359 : 0xb7c69c, isDark ? 1.65 : 1.35);
    sageRim.position.set(-8, -5, 6);
    scene.add(sageRim);

    const warmFill = new THREE.PointLight(isDark ? 0x9c7b38 : 0xf8f1e3, isDark ? 4.2 : 6.5, 30);
    warmFill.position.set(0, 2.5, 8);
    scene.add(warmFill);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const geometries = [];
    const materials = [];
    const sculptures = [];
    const morphTargets = [];

    const makeLiquidGlassMaterial = (colorHex, emissiveHex) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: colorHex,
        emissive: emissiveHex,
        emissiveIntensity: isDark ? 0.14 : 0.1,
        transparent: true,
        opacity: isDark ? 0.38 : 0.48,
        roughness: 0.08,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: isDark ? 1.15 : 1.4,
      });
      materials.push(mat);
      return mat;
    };

    const champagneQuartz = isDark
      ? makeLiquidGlassMaterial(0x3a462b, 0x222a19)
      : makeLiquidGlassMaterial(0xf8f1e3, 0xfffaf0);
    const sageOliveGlass = isDark
      ? makeLiquidGlassMaterial(0x556d2f, 0x3b4c20)
      : makeLiquidGlassMaterial(0xb7c69c, 0xd8e2c7);
    const warmPearl = isDark
      ? makeLiquidGlassMaterial(0x2d3623, 0x1e2417)
      : makeLiquidGlassMaterial(0xfffdf8, 0xfaf6ec);
    const honeyGold = isDark
      ? makeLiquidGlassMaterial(0x7a6232, 0x453517)
      : makeLiquidGlassMaterial(0xdfc394, 0xf3e4c6);

    // 1. Fluid TorusKnot Liquid Ribbon (framed gently on upper-right edge)
    const knotGeo = new THREE.TorusKnotGeometry(1.05, 0.27, 72, 16);
    geometries.push(knotGeo);
    const knotMesh = new THREE.Mesh(knotGeo, sageOliveGlass);
    knotMesh.position.set(5.2, 1.65, -1.6);
    knotMesh.scale.setScalar(0.86 * intensity);
    rootGroup.add(knotMesh);
    sculptures.push({
      mesh: knotMesh,
      basePos: knotMesh.position.clone(),
      baseScale: 0.86 * intensity,
      offset: new THREE.Vector3(),
      speed: 0.42,
      amp: 0.24,
      rotSpeed: { x: 0.07, y: 0.11, z: 0.04 },
      depthSpeed: 0.34,
      phase: 0.4,
    });

    // 2. Three Vertex-Morphing Sculpted Liquid Glass Droplets around viewport perimeter
    const dropletDetail = 2;
    const dropletSpecs = [
      {
        pos: [-5.1, -1.15, -1.4],
        radius: 1.02,
        scale: 0.95 * intensity,
        mat: champagneQuartz,
        phase: 1.2,
        freq: 1.55,
        morphAmp: 0.085,
        depthSpeed: 0.4,
      },
      {
        pos: [-4.1, 2.55, -2.5],
        radius: 0.78,
        scale: 0.88 * intensity,
        mat: warmPearl,
        phase: 2.6,
        freq: 1.75,
        morphAmp: 0.075,
        depthSpeed: 0.24,
      },
      {
        pos: [4.65, -2.15, -2.1],
        radius: 0.84,
        scale: 0.9 * intensity,
        mat: honeyGold,
        phase: 4.0,
        freq: 1.65,
        morphAmp: 0.08,
        depthSpeed: 0.3,
      },
    ];

    dropletSpecs.forEach((spec) => {
      const geo = new THREE.IcosahedronGeometry(spec.radius, dropletDetail);
      geometries.push(geo);
      const posAttr = geo.getAttribute('position');
      const basePositions = new Float32Array(posAttr.array.length);
      basePositions.set(posAttr.array);
      morphTargets.push({
        geo,
        posAttr,
        basePositions,
        phase: spec.phase,
        freq: spec.freq,
        amp: spec.morphAmp,
      });

      const droplet = new THREE.Mesh(geo, spec.mat);
      droplet.position.set(...spec.pos);
      droplet.scale.setScalar(spec.scale);
      rootGroup.add(droplet);
      sculptures.push({
        mesh: droplet,
        basePos: droplet.position.clone(),
        baseScale: spec.scale,
        offset: new THREE.Vector3(),
        speed: 0.5,
        amp: 0.22,
        rotSpeed: { x: 0.04, y: 0.06, z: 0.03 },
        depthSpeed: spec.depthSpeed,
        phase: spec.phase,
      });
    });

    // 3. Subtle floating sunlit dust motes
    const dustCount = isMobileViewport ? 32 : 56;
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
      color: 0xc99c4d,
      size: 0.055,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    materials.push(dustMat);
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    rootGroup.add(dustPoints);

    // Interactive state: pointer parallax, scroll depth, gentle ripple impulse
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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let rafId = 0;
    let isDisposed = false;
    let isInViewport = true;
    let isTabActive = typeof document !== 'undefined' ? !document.hidden : true;
    let lastRenderTime = 0;
    const clock = new THREE.Clock();
    const cursorWorld = new THREE.Vector3();
    const tempTargetOffset = new THREE.Vector3();
    const tempScaleVec = new THREE.Vector3();

    const animate = (nowMs = performance.now()) => {
      if (isDisposed || !isInViewport || !isTabActive) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      // Throttle backdrop slightly (~45fps max) to keep scrolling silky smooth
      if (nowMs - lastRenderTime < 22) return;
      lastRenderTime = nowMs;
      const elapsed = clock.getElapsedTime();

      pointer.nx += (pointer.targetNx - pointer.nx) * 0.06;
      pointer.ny += (pointer.targetNy - pointer.ny) * 0.06;
      scrollState.current += (scrollState.target - scrollState.current) * 0.07;

      cursorWorld.set(pointer.nx * 6.4, pointer.ny * 3.8, 0);

      rootGroup.rotation.y = pointer.nx * 0.09;
      rootGroup.rotation.x = -pointer.ny * 0.05;

      while (ripples.length > 0 && nowMs - ripples[0].start > 1500) {
        ripples.shift();
      }

      // Organic liquid vertex undulation on droplet forms
      for (let m = 0; m < morphTargets.length; m += 1) {
        const mt = morphTargets[m];
        const { posAttr, basePositions, phase, freq, amp } = mt;
        const arr = posAttr.array;
        for (let idx = 0; idx < arr.length; idx += 3) {
          const bx = basePositions[idx];
          const by = basePositions[idx + 1];
          const bz = basePositions[idx + 2];
          const wave =
            Math.sin(bx * freq + elapsed * 0.85 + phase) *
            Math.cos(by * (freq * 0.9) + elapsed * 0.65) *
            Math.sin(bz * 1.15 - elapsed * 0.55 + phase);
          const disp = 1 + wave * amp;
          arr[idx] = bx * disp;
          arr[idx + 1] = by * disp;
          arr[idx + 2] = bz * disp;
        }
        posAttr.needsUpdate = true;
        mt.geo.computeVertexNormals();
      }

      const scrollShift = Math.min(4.5, scrollState.current * 0.0032);

      for (let i = 0; i < sculptures.length; i += 1) {
        const s = sculptures[i];
        const idleX = Math.cos(elapsed * (s.speed * 0.7) + s.phase) * (s.amp * 0.45);
        const idleY = Math.sin(elapsed * s.speed + s.phase) * s.amp;
        const scrollYOffset = scrollShift * s.depthSpeed;

        tempTargetOffset.set(0, 0, 0);

        if (pointer.active) {
          const dx = s.basePos.x + idleX - cursorWorld.x;
          const dy = s.basePos.y + idleY - cursorWorld.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 4.4 && dist > 0.001) {
            const strength = (1 - dist / 4.4) * 0.8;
            tempTargetOffset.x += (dx / dist) * strength;
            tempTargetOffset.y += (dy / dist) * strength;
            tempTargetOffset.z += strength * 0.3;
          }
        }

        let rippleScaleBoost = 0;
        for (let r = 0; r < ripples.length; r += 1) {
          const rip = ripples[r];
          const ageSec = (nowMs - rip.start) / 1000;
          const waveRadius = ageSec * 6.5;
          const dx = s.basePos.x - rip.x;
          const dy = s.basePos.y - rip.y;
          const dist = Math.hypot(dx, dy);
          const band =
            Math.exp(-Math.pow(dist - waveRadius, 2) / 1.4) * Math.max(0, 1 - ageSec / 1.4);
          if (band > 0.01 && dist > 0.001) {
            tempTargetOffset.x += (dx / dist) * band * 0.7;
            tempTargetOffset.y += (dy / dist) * band * 0.7;
            tempTargetOffset.z += band * 0.45;
            rippleScaleBoost += band * 0.09;
          }
        }

        s.offset.lerp(tempTargetOffset, 0.08);
        s.mesh.position.set(
          s.basePos.x + idleX + s.offset.x,
          s.basePos.y + idleY + s.offset.y + scrollYOffset,
          s.basePos.z + s.offset.z
        );

        const nextScale = s.baseScale * (1 + rippleScaleBoost);
        tempScaleVec.setScalar(nextScale);
        s.mesh.scale.lerp(tempScaleVec, 0.14);

        s.mesh.rotation.x += s.rotSpeed.x * 0.008;
        s.mesh.rotation.y += s.rotSpeed.y * 0.008 + pointer.nx * 0.0015;
        s.mesh.rotation.z += s.rotSpeed.z * 0.008;
      }

      const posAttr = dustGeo.getAttribute('position');
      for (let i = 0; i < dustCount; i += 1) {
        const bx = dustBase[i * 3];
        const by = dustBase[i * 3 + 1];
        const bz = dustBase[i * 3 + 2];
        const ph = dustPhases[i];
        const x = bx + Math.sin(elapsed * 0.35 + ph) * 0.24;
        const y = by + Math.cos(elapsed * 0.4 + ph) * 0.2 + scrollShift * 0.14;
        posAttr.setXYZ(i, x, y, bz);
      }
      posAttr.needsUpdate = true;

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
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pointerdown', handleBackgroundClick);
      resizeObserver.disconnect();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [intensity, disabled, isTouchOrTablet, isDark]);

  if (disabled || webglUnsupported || isTouchOrTablet) {
    return (
      <div
        className={`pointer-events-none overflow-hidden ${className}`}
        aria-hidden="true"
      >
        <div
          className="ambient-pool-a absolute -top-20 -right-16 w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full opacity-75"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(85, 109, 47, 0.28) 0%, rgba(53, 68, 30, 0.14) 45%, rgba(18, 21, 15, 0) 72%)'
              : 'radial-gradient(circle, rgba(255, 248, 233, 0.92) 0%, rgba(248, 241, 227, 0.48) 45%, rgba(248, 241, 227, 0) 72%)',
          }}
        />
        <div
          className="ambient-pool-b absolute top-[32%] -left-24 w-[320px] h-[320px] sm:w-[440px] sm:h-[440px] rounded-full opacity-65"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(143, 179, 89, 0.18) 0%, rgba(85, 109, 47, 0.08) 48%, rgba(18, 21, 15, 0) 74%)'
              : 'radial-gradient(circle, rgba(201, 214, 176, 0.72) 0%, rgba(183, 198, 156, 0.32) 48%, rgba(183, 198, 156, 0) 74%)',
          }}
        />
        <div
          className="ambient-pool-a absolute -bottom-24 right-[10%] w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] rounded-full opacity-60"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(226, 168, 75, 0.14) 0%, rgba(154, 114, 48, 0.06) 50%, rgba(18, 21, 15, 0) 75%)'
              : 'radial-gradient(circle, rgba(252, 249, 242, 0.88) 0%, rgba(223, 195, 148, 0.28) 50%, rgba(223, 195, 148, 0) 75%)',
          }}
        />
      </div>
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
