'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import * as THREE from 'three';
import { useGarment } from './useGarment';
import s from './FabricView.module.css';

const cloth = new THREE.PlaneGeometry(1, 1, 24, 24);
const flat = new THREE.PlaneGeometry(1, 1);
const MAX_ZOOM = 4;
const CLOSE_UP = 2.6;
const NEARLY_WHOLE = 1.05;

interface Point {
  x: number;
  y: number;
}

interface View {
  zoom: number;
  x: number;
  y: number;
  tiltX: number;
  tiltY: number;
  touched: number;
}

const clampPan = (view: View) => {
  const reach = (1 - 1 / view.zoom) * 0.5;
  view.x = Math.max(-reach, Math.min(reach, view.x));
  view.y = Math.max(-reach, Math.min(reach, view.y));
};

interface PieceProps {
  url: string;
  fabric: string;
  view: RefObject<View>;
  calm: boolean;
}

function Piece({ url, fabric, view, calm }: PieceProps) {
  const { viewport } = useThree();
  const { map, materials } = useGarment(url, fabric);
  const group = useRef<THREE.Group>(null);
  const shown = useRef({ zoom: 1, x: 0, y: 0, tiltX: 0, tiltY: 0, time: 0 });

  useEffect(() => {
    if (!materials) return;
    materials.cloth.uniforms.uLoose.value = 0;
    materials.cloth.uniforms.uRelief.value = 1.5;
    materials.shadow.uniforms.uOpacity.value = 0.3;
  }, [materials]);

  useFrame((_, dt) => {
    if (!group.current || !materials) return;
    const target = view.current;
    const now = shown.current;
    now.time += Math.min(dt, 0.1);
    const idle = !calm && performance.now() - target.touched > 2500;
    const tiltX = idle ? Math.sin(now.time * 0.7) * 0.75 : target.tiltX;
    const tiltY = idle ? 0.25 + Math.cos(now.time * 0.5) * 0.35 : target.tiltY;

    const ease = calm ? 1 : 1 - Math.exp(-dt * 9);
    now.zoom += (target.zoom - now.zoom) * ease;
    now.x += (target.x - now.x) * ease;
    now.y += (target.y - now.y) * ease;
    now.tiltX += (tiltX - now.tiltX) * ease;
    now.tiltY += (tiltY - now.tiltY) * ease;

    const lean = calm ? 0 : 1 / now.zoom;
    group.current.scale.setScalar(now.zoom);
    group.current.position.set(-now.x * viewport.width * now.zoom, -now.y * viewport.height * now.zoom, 0);
    group.current.rotation.set(-now.tiltY * 0.13 * lean, now.tiltX * 0.3 * lean, 0);
    materials.cloth.uniforms.uLight.value.set(now.tiltX * 3.2, now.tiltY * 3 + 0.8, -4.4);
  });

  if (!map || !materials) return null;
  const image = map.image as HTMLImageElement;
  const fit = Math.min((viewport.width * 0.84) / image.width, (viewport.height * 0.86) / image.height);
  const width = image.width * fit;
  const height = image.height * fit;
  return (
    <group ref={group}>
      <mesh
        geometry={flat}
        material={materials.shadow}
        scale={[width * 1.35, height * 1.35, 1]}
        position={[0.1, -0.2, -0.4]}
        renderOrder={-1}
      />
      <mesh geometry={cloth} material={materials.cloth} scale={[width, height, 1]} />
    </group>
  );
}

interface Props {
  url: string;
  fabric: string;
  name: string;
  calm: boolean;
}

export default function FabricView({ url, fabric, name, calm }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ zoom: 1, x: 0, y: 0, tiltX: 0, tiltY: 0, touched: 0 });
  const fingers = useRef(new Map<number, Point>());
  const gesture = useRef({ moved: 0, gap: 0 });
  const [zoomed, setZoomed] = useState(false);

  const locate = (e: { clientX: number; clientY: number }): Point => {
    const { left, top, width, height } = box.current!.getBoundingClientRect();
    return { x: (e.clientX - left) / width - 0.5, y: 0.5 - (e.clientY - top) / height };
  };

  const zoomTo = (zoom: number, point: Point = { x: 0, y: 0 }) => {
    const current = view.current;
    const next = Math.max(1, Math.min(MAX_ZOOM, zoom));
    current.x += point.x / current.zoom - point.x / next;
    current.y += point.y / current.zoom - point.y / next;
    current.zoom = next;
    clampPan(current);
    setZoomed(next > NEARLY_WHOLE);
  };

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const wheel = (e: WheelEvent) => {
      // Trackpad pinches arrive as wheel events with ctrlKey set.
      if (!e.ctrlKey && view.current.zoom === 1) return;
      e.preventDefault();
      zoomTo(view.current.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.003)), locate(e));
    };
    // React adds wheel listeners as passive, which can't prevent the page from scrolling.
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  const start = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (!fingers.current.size) gesture.current = { moved: 0, gap: 0 };
    fingers.current.set(e.pointerId, locate(e));
    if (view.current.zoom > 1) e.currentTarget.setPointerCapture(e.pointerId);
  };

  const pinch = (a: Point, b: Point) => {
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (gesture.current.gap) zoomTo((view.current.zoom * gap) / gesture.current.gap, middle);
    gesture.current.gap = gap;
  };

  const move = (e: PointerEvent) => {
    const current = view.current;
    const point = locate(e);
    current.tiltX = point.x * 2;
    current.tiltY = point.y * 2;
    current.touched = performance.now();

    const previous = fingers.current.get(e.pointerId);
    if (!previous) return;
    fingers.current.set(e.pointerId, point);
    gesture.current.moved += Math.hypot(point.x - previous.x, point.y - previous.y);
    if (fingers.current.size === 2) {
      const [a, b] = fingers.current.values();
      pinch(a, b);
    } else if (current.zoom > 1) {
      current.x -= (point.x - previous.x) / current.zoom;
      current.y -= (point.y - previous.y) / current.zoom;
      clampPan(current);
    }
  };

  const end = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    gesture.current.gap = 0;
    const tapped = e.type === 'pointerup' && !fingers.current.size && gesture.current.moved < 0.015;
    if (tapped) zoomTo(view.current.zoom > NEARLY_WHOLE ? 1 : CLOSE_UP, locate(e));
    if (view.current.zoom <= NEARLY_WHOLE) zoomTo(1);
  };

  return (
    <div
      ref={box}
      className={s.box}
      data-zoomed={zoomed}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <Canvas
        dpr={[1, 2.5]}
        camera={{ fov: 30, position: [0, 0, 7] }}
        gl={{ alpha: true, antialias: true }}
        role="img"
        aria-label={name}
      >
        <Piece url={url} fabric={fabric} view={view} calm={calm} />
      </Canvas>
      <button className={s.zoom} onClick={() => zoomTo(zoomed ? 1 : CLOSE_UP)}>
        {zoomed ? 'Show the whole piece' : 'Look closer'}
      </button>
    </div>
  );
}
