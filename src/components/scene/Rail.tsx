'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { StoredItem } from '@/lib/db';
import { garmentMaterial, loadTexture, shadowMaterial } from './garment';
import { place, settle, stepSwing } from './motion';

const RAIL_Y = 1.92;
const HEIGHT: Partial<Record<StoredItem['category'], number>> = { top: 2.35, outerwear: 2.55, bottom: 2.95, dress: 3.05 };

export interface RailState {
  at: number;
  speed: number;
  target: number | null;
  dragging: boolean;
}

function Lighting() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return <directionalLight position={[-3, 4, 5]} intensity={1.4} />;
}

function Pole() {
  return (
    <mesh position={[0, RAIL_Y, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.045, 0.045, 40, 32]} />
      <meshStandardMaterial color="#c8973f" metalness={1} roughness={0.2} />
    </mesh>
  );
}

const hook = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([[-0.075, -0.03], [-0.07, 0.045], [0, 0.085], [0.07, 0.045], [0.06, -0.04], [0.005, -0.1], [0, -0.3]].map(([x, y]) => new THREE.Vector3(x, y, 0))),
  48, 0.011, 10,
);
const arms = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([[-0.5, -0.5], [-0.32, -0.41], [0, -0.3], [0.32, -0.41], [0.5, -0.5]].map(([x, y]) => new THREE.Vector3(x, y, -0.05))),
  40, 0.034, 12,
);
const clipBar = new THREE.CylinderGeometry(0.014, 0.014, 1.1, 12).rotateZ(Math.PI / 2).translate(0, -0.3, 0);
const clip = new THREE.CapsuleGeometry(0.036, 0.09, 6, 14);

function Hanger({ clips }: { clips: boolean }) {
  const steel = <meshStandardMaterial color="#d9dbe0" metalness={1} roughness={0.22} />;
  return (
    <group>
      <mesh geometry={hook}>{steel}</mesh>
      {clips ? (
        <>
          <mesh geometry={clipBar}>{steel}</mesh>
          {[-0.36, 0.36].map((x) => (
            <mesh key={x} geometry={clip} position={[x, -0.36, 0.09]}>
              <meshStandardMaterial color="#23222f" roughness={0.35} metalness={0.3} />
            </mesh>
          ))}
        </>
      ) : (
        <mesh geometry={arms}>
          <meshStandardMaterial color="#8a5a33" roughness={0.42} metalness={0.05} />
        </mesh>
      )}
    </group>
  );
}

const plane = new THREE.PlaneGeometry(1, 1, 28, 36);
const flat = new THREE.PlaneGeometry(1, 1);

function Garment({ item, url, index, state, pointer, calm }: { item: StoredItem; url: string; index: number; state: RefObject<RailState>; pointer: RefObject<THREE.Vector2>; calm: boolean }) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const shade = useRef<THREE.Mesh>(null);
  const swing = useRef({ angle: 0, speed: 0 });
  const last = useRef({ v: 0, enter: 0 });
  const [map, setMap] = useState<THREE.Texture>();

  useEffect(() => {
    let live = true;
    loadTexture(url).then((t) => live && setMap(t), () => {});
    return () => { live = false; };
  }, [url]);

  const mats = useMemo(() => (map ? { cloth: garmentMaterial(map, item.fabric), shadow: shadowMaterial(map) } : null), [map, item.fabric]);
  useEffect(() => () => { mats?.cloth.dispose(); mats?.shadow.dispose(); }, [mats]);

  const size = useMemo(() => {
    if (!map) return { w: 1, h: 1 };
    const { width, height } = map.image as HTMLImageElement;
    const h = HEIGHT[item.category] ?? 2.3;
    const w = (h * width) / height;
    const k = Math.min(1, 2.5 / w);
    return { w: w * k, h: h * k };
  }, [map, item.category]);

  const time = useRef(index);

  useFrame((_, dt) => {
    const s = state.current;
    const g = root.current;
    if (!s || !g || !mats || !body.current) return;
    const d = index - s.at;
    const p = place(d);
    last.current.enter = Math.min(1, last.current.enter + dt * (calm ? 10 : 1.1));
    const enter = 1 - (1 - last.current.enter) ** 4;
    g.visible = Math.abs(d) < 8;
    g.position.set(p.x + (1 - enter) * (5 + index * 0.6), RAIL_Y, p.z * enter);
    const accel = (s.speed - last.current.v) / Math.max(dt, 1 / 120);
    last.current.v = s.speed;
    swing.current = calm ? { angle: 0, speed: 0 } : stepSwing(swing.current, Math.max(-70, Math.min(70, accel * 0.55 + (1 - last.current.enter) * 14)), dt);
    const a = swing.current.angle;
    const focus = Math.max(0, 1 - Math.abs(d));
    const hover = pointer.current ?? new THREE.Vector2();
    g.rotation.set(0, p.turn + focus * hover.x * 0.22, a * 0.55);
    const u = mats.cloth.uniforms;
    u.uSway.value = -a * 0.8;
    u.uTwist.value = swing.current.speed * 0.05;
    u.uTime.value = calm ? 0 : (time.current += Math.min(dt, 0.1));
    u.uDim.value = (1 - focus) * 0.12;
    u.uLight.value.set(-1.4 + focus * (hover.x * 3 + 1), 2 + focus * hover.y * 2.4, -2.6);
    if (shade.current) shade.current.position.set(0.16 - a * 0.4, -0.2 - size.h / 2 - 0.12, -0.42 - p.z * 0.5);
    mats.shadow.uniforms.uOpacity.value = 0.16 + focus * 0.12;
  });

  const top = item.category === 'bottom' ? -0.33 : -0.27;
  return (
    <group ref={root}>
      <Hanger clips={item.category === 'bottom'} />
      {mats && (
        <group ref={body}>
          <mesh ref={shade} geometry={flat} material={mats.shadow} scale={[size.w * 1.35, size.h * 1.35, 1]} renderOrder={-1} />
          <mesh geometry={plane} material={mats.cloth} position={[0, top - size.h / 2, 0.01]} scale={[size.w, size.h, 1]} />
        </group>
      )}
    </group>
  );
}

function Drive({ state, count, onFocus }: { state: RefObject<RailState>; count: number; onFocus: (i: number) => void }) {
  const shown = useRef(-1);
  useFrame((_, delta) => {
    const s = state.current;
    if (!s) return;
    const dt = Math.min(delta, 1 / 30);
    if (!s.dragging) {
      if (s.target === null) s.target = settle(s.at, s.speed, count);
      s.speed += (90 * (s.target - s.at) - 17 * s.speed) * dt;
      s.at += s.speed * dt;
    }
    const near = Math.max(0, Math.min(count - 1, Math.round(s.at)));
    if (near !== shown.current) {
      shown.current = near;
      onFocus(near);
    }
  });
  return null;
}

function Frame() {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const y = aspect < 0.8 ? 0.5 : 0.32;
    cam.position.set(0, y, aspect < 0.8 ? 8.4 : 7.6);
    cam.lookAt(0, y, 0);
    cam.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

export default function Rail({ items, images, state, onFocus, active, calm }: { items: StoredItem[]; images: Map<string, string>; state: RefObject<RailState>; onFocus: (i: number) => void; active: boolean; calm: boolean }) {
  const pointer = useRef(new THREE.Vector2());
  useEffect(() => {
    if (calm) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') pointer.current.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    };
    addEventListener('pointermove', move, { passive: true });
    return () => removeEventListener('pointermove', move);
  }, [calm]);

  return (
    <Canvas dpr={[1, 2]} frameloop={active ? 'always' : 'never'} camera={{ fov: 32, near: 0.1, far: 60 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} aria-hidden>
      <Frame />
      <Lighting />
      <Drive state={state} count={items.length} onFocus={onFocus} />
      <Pole />
      {items.map((i, n) => images.has(i.id) && <Garment key={i.id} item={i} url={images.get(i.id)!} index={n} state={state} pointer={pointer} calm={calm} />)}
    </Canvas>
  );
}
