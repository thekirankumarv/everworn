'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { garmentMaterial, loadTexture, shadowMaterial } from './garment';
import s from './FabricView.module.css';

const plane = new THREE.PlaneGeometry(1, 1, 24, 24);
const flat = new THREE.PlaneGeometry(1, 1);
const MAX = 4;

interface View { zoom: number; x: number; y: number; px: number; py: number; touched: number }

const clampPan = (v: View) => {
  const reach = (1 - 1 / v.zoom) * 0.5;
  v.x = Math.max(-reach, Math.min(reach, v.x));
  v.y = Math.max(-reach, Math.min(reach, v.y));
};

function Piece({ url, fabric, view, calm }: { url: string; fabric: string; view: React.RefObject<View>; calm: boolean }) {
  const { viewport } = useThree();
  const group = useRef<THREE.Group>(null);
  const [map, setMap] = useState<THREE.Texture>();
  const now = useRef({ zoom: 1, x: 0, y: 0, tx: 0, ty: 0, t: 0 });

  useEffect(() => {
    let live = true;
    loadTexture(url).then((t) => live && setMap(t), () => {});
    return () => { live = false; };
  }, [url]);

  const mats = useMemo(() => (map ? { cloth: garmentMaterial(map, fabric), shadow: shadowMaterial(map) } : null), [map, fabric]);
  useEffect(() => () => { mats?.cloth.dispose(); mats?.shadow.dispose(); }, [mats]);
  useEffect(() => {
    if (!mats) return;
    mats.cloth.uniforms.uLoose.value = 0;
    mats.cloth.uniforms.uRelief.value = 1.5;
    mats.shadow.uniforms.uOpacity.value = 0.3;
  }, [mats]);

  useFrame((_, dt) => {
    const v = view.current;
    if (!v || !group.current || !mats) return;
    const n = now.current;
    n.t += Math.min(dt, 0.1);
    const k = calm ? 1 : 1 - Math.exp(-dt * 9);
    const idle = !calm && performance.now() - v.touched > 2500;
    const px = idle ? Math.sin(n.t * 0.7) * 0.75 : v.px;
    const py = idle ? 0.25 + Math.cos(n.t * 0.5) * 0.35 : v.py;
    n.zoom += (v.zoom - n.zoom) * k;
    n.x += (v.x - n.x) * k;
    n.y += (v.y - n.y) * k;
    n.tx += (px - n.tx) * k;
    n.ty += (py - n.ty) * k;
    const lean = calm ? 0 : 1 / n.zoom;
    group.current.scale.setScalar(n.zoom);
    group.current.position.set(-n.x * viewport.width * n.zoom, -n.y * viewport.height * n.zoom, 0);
    group.current.rotation.set(-n.ty * 0.13 * lean, n.tx * 0.3 * lean, 0);
    mats.cloth.uniforms.uLight.value.set(n.tx * 3.2, n.ty * 3 + 0.8, -4.4);
  });

  if (!map || !mats) return null;
  const { width, height } = map.image as HTMLImageElement;
  const fit = Math.min((viewport.width * 0.84) / width, (viewport.height * 0.86) / height);
  const w = width * fit;
  const h = height * fit;
  return (
    <group ref={group}>
      <mesh geometry={flat} material={mats.shadow} scale={[w * 1.35, h * 1.35, 1]} position={[0.1, -0.2, -0.4]} renderOrder={-1} />
      <mesh geometry={plane} material={mats.cloth} scale={[w, h, 1]} />
    </group>
  );
}

export default function FabricView({ url, fabric, name, calm }: { url: string; fabric: string; name: string; calm: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ zoom: 1, x: 0, y: 0, px: 0, py: 0, touched: 0 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, gap: 0 });
  const [zoomed, setZoomed] = useState(false);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width - 0.5, y: 0.5 - (e.clientY - r.top) / r.height };
  };
  const zoomTo = (zoom: number, p = { x: 0, y: 0 }) => {
    const v = view.current;
    const next = Math.max(1, Math.min(MAX, zoom));
    v.x += p.x / v.zoom - p.x / next;
    v.y += p.y / v.zoom - p.y / next;
    v.zoom = next;
    clampPan(v);
    setZoomed(next > 1.05);
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && view.current.zoom === 1) return;
      e.preventDefault();
      zoomTo(view.current.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.003)), at(e));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const move = (e: React.PointerEvent) => {
    const v = view.current;
    const p = at(e);
    v.px = p.x * 2;
    v.py = p.y * 2;
    v.touched = performance.now();
    const old = fingers.current.get(e.pointerId);
    if (!old) return;
    fingers.current.set(e.pointerId, p);
    gesture.current.moved += Math.hypot(p.x - old.x, p.y - old.y);
    const pts = [...fingers.current.values()];
    if (pts.length === 2) {
      const gap = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (gesture.current.gap) zoomTo((v.zoom * gap) / gesture.current.gap, { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 });
      gesture.current.gap = gap;
    } else if (v.zoom > 1) {
      v.x -= (p.x - old.x) / v.zoom;
      v.y -= (p.y - old.y) / v.zoom;
      clampPan(v);
    }
  };
  const end = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    gesture.current.gap = 0;
    if (e.type === 'pointerup' && !fingers.current.size && gesture.current.moved < 0.015) zoomTo(view.current.zoom > 1.05 ? 1 : 2.6, at(e));
    if (view.current.zoom <= 1.05) zoomTo(1);
  };

  return (
    <div
      ref={box}
      className={s.box}
      data-zoomed={zoomed}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        if (!fingers.current.size) gesture.current = { moved: 0, gap: 0 };
        fingers.current.set(e.pointerId, at(e));
        if (view.current.zoom > 1) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <Canvas dpr={[1, 2.5]} camera={{ fov: 30, position: [0, 0, 7] }} gl={{ alpha: true, antialias: true }} role="img" aria-label={name}>
        <Piece url={url} fabric={fabric} view={view} calm={calm} />
      </Canvas>
      <button className={s.zoom} onClick={() => zoomTo(zoomed ? 1 : 2.6)}>{zoomed ? 'Show the whole piece' : 'Look closer'}</button>
    </div>
  );
}
