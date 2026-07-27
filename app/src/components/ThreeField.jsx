import React, { useEffect, useRef } from "react";
import * as THREE from "three";

// A dense wireframe sphere made of ~28 great-circle rings, each oriented
// differently (Fibonacci-sphere distribution for even coverage). Viewed
// with real perspective, this single rotating object naturally reads as
// a "barrel" from some angles and as near-parallel lines from others,
// that's the actual mechanism behind Tempo's effect, not a coincidence:
// a wireframe sphere IS a barrel from the front and a fan of lines edge-on.
//
// Rotation is driven directly by raw scroll position (not React state,
// mutated straight into the Three.js objects every frame) so it never
// waits on a re-render and never stutters.

const RING_COUNT = 32;
const SEGMENTS = 96;
const RADIUS = 2.05;

export default function ThreeField() {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const width = mount.clientWidth;
    const height = mount.clientHeight;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 5.4);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    // ---- build the wireframe sphere of great circles ----
    const group = new THREE.Group();
    const goldenAngle = Math.PI * (1 + Math.sqrt(5));

    const circlePoints = [];
    for (let s = 0; s <= SEGMENTS; s++) {
      const t = (s / SEGMENTS) * Math.PI * 2;
      circlePoints.push(new THREE.Vector3(Math.cos(t) * RADIUS, Math.sin(t) * RADIUS, 0));
    }
    const baseGeo = new THREE.BufferGeometry().setFromPoints(circlePoints);

    for (let i = 0; i < RING_COUNT; i++) {
      const bright = i % 4 === 0;
      const material = new THREE.LineBasicMaterial({
        color: bright ? 0x6e6e6e : 0x333333,
        transparent: true,
        opacity: bright ? 0.85 : 0.5,
      });
      const line = new THREE.LineLoop(baseGeo, material);

      // Fibonacci-sphere distribution: even coverage of orientations
      const phi = Math.acos(1 - (2 * (i + 0.5)) / RING_COUNT);
      const theta = goldenAngle * i;
      line.rotation.x = phi;
      line.rotation.y = theta;
      group.add(line);
    }
    group.position.x = 1.9;
    scene.add(group);

    // ---- scroll-driven rotation, mutated directly, no React state ----
    let scrollY = window.scrollY;
    const onScroll = () => { scrollY = window.scrollY; };
    window.addEventListener("scroll", onScroll, { passive: true });

    const FADE_DISTANCE = 900; // px of scroll to fade from full to faint
    const MIN_OPACITY = 0.05;
    let currentOpacity = 1;

    let idle = 0;
    let raf;
    const animate = () => {
      idle += 0.0022;
      group.rotation.y = scrollY * 0.0026 + idle;
      group.rotation.x = 0.35 + Math.sin(scrollY * 0.0014 + idle * 0.6) * 0.22;
      group.rotation.z = Math.sin(idle * 0.35) * 0.08;

      // Fade out on the way down, fade back in on the way up. This reads
      // straight off current scroll position every frame, so it's fully
      // reversible, not a one-shot animation.
      const targetOpacity = Math.max(MIN_OPACITY, Math.min(1, 1 - scrollY / FADE_DISTANCE));
      currentOpacity += (targetOpacity - currentOpacity) * 0.08;
      mount.style.opacity = currentOpacity;

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    // ---- resize handling ----
    const onResize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      baseGeo.dispose();
      group.children.forEach((line) => line.material.dispose());
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="three-field" aria-hidden="true" />;
}
