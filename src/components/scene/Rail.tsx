'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { StoredItem } from '@/lib/db';
import { place, settle, stepSwing } from './motion';
import { useGarment } from './useGarment';

const RAIL_Y = 1.92;
const HEIGHT: Partial<Record<StoredItem['category'], number>> = {
  top: 2.35,
  outerwear: 2.55,
  bottom: 2.95,
  dress: 3.05,
};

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

const tube = (points: [number, number][], z: number, segments: number, radius: number, sides: number) => {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, z)));
  return new THREE.TubeGeometry(curve, segments, radius, sides);
};

const HOOK_POINTS: [number, number][] = [
  [-0.075, -0.03],
  [-0.07, 0.045],
  [0, 0.085],
  [0.07, 0.045],
  [0.06, -0.04],
  [0.005, -0.1],
  [0, -0.3],
];
const ARM_POINTS: [number, number][] = [
  [-0.5, -0.5],
  [-0.32, -0.41],
  [0, -0.3],
  [0.32, -0.41],
  [0.5, -0.5],
];
const hook = tube(HOOK_POINTS, 0, 48, 0.011, 10);
const arms = tube(ARM_POINTS, -0.05, 40, 0.034, 12);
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

const cloth = new THREE.PlaneGeometry(1, 1, 28, 36);
const flat = new THREE.PlaneGeometry(1, 1);

interface GarmentProps {
  item: StoredItem;
  url: string;
  index: number;
  state: RefObject<RailState>;
  pointer: RefObject<THREE.Vector2>;
  calm: boolean;
}

function Garment({ item, url, index, state, pointer, calm }: GarmentProps) {
  const { map, materials } = useGarment(url, item.fabric);
  const root = useRef<THREE.Group>(null);
  const shade = useRef<THREE.Mesh>(null);
  const swing = useRef({ angle: 0, speed: 0 });
  const railSpeed = useRef(0);
  const arrival = useRef(0);
  const time = useRef(index);

  const size = useMemo(() => {
    if (!map) return { width: 1, height: 1 };
    const image = map.image as HTMLImageElement;
    const height = HEIGHT[item.category] ?? 2.3;
    const width = (height * image.width) / image.height;
    const fit = Math.min(1, 2.5 / width);
    return { width: width * fit, height: height * fit };
  }, [map, item.category]);

  useFrame((_, dt) => {
    const group = root.current;
    if (!group || !materials) return;
    const rail = state.current;
    const offset = index - rail.at;
    const spot = place(offset);
    const focus = Math.max(0, 1 - Math.abs(offset));

    arrival.current = Math.min(1, arrival.current + dt * (calm ? 10 : 1.1));
    const arrived = 1 - (1 - arrival.current) ** 4;
    group.visible = Math.abs(offset) < 8;
    group.position.set(spot.x + (1 - arrived) * (5 + index * 0.6), RAIL_Y, spot.z * arrived);

    const acceleration = (rail.speed - railSpeed.current) / Math.max(dt, 1 / 120);
    railSpeed.current = rail.speed;
    const push = Math.max(-70, Math.min(70, acceleration * 0.55 + (1 - arrival.current) * 14));
    swing.current = calm ? { angle: 0, speed: 0 } : stepSwing(swing.current, push, dt);
    const { angle, speed } = swing.current;
    const hover = pointer.current;
    group.rotation.set(0, spot.turn + focus * hover.x * 0.22, angle * 0.55);

    if (!calm) time.current += Math.min(dt, 0.1);
    const { uniforms } = materials.cloth;
    uniforms.uSway.value = -angle * 0.8;
    uniforms.uTwist.value = speed * 0.05;
    uniforms.uTime.value = calm ? 0 : time.current;
    uniforms.uDim.value = (1 - focus) * 0.12;
    uniforms.uLight.value.set(-1.4 + focus * (hover.x * 3 + 1), 2 + focus * hover.y * 2.4, -2.6);
    materials.shadow.uniforms.uOpacity.value = 0.16 + focus * 0.12;
    shade.current?.position.set(0.16 - angle * 0.4, -0.2 - size.height / 2 - 0.12, -0.42 - spot.z * 0.5);
  });

  const top = item.category === 'bottom' ? -0.33 : -0.27;
  return (
    <group ref={root}>
      <Hanger clips={item.category === 'bottom'} />
      {materials && (
        <>
          <mesh
            ref={shade}
            geometry={flat}
            material={materials.shadow}
            scale={[size.width * 1.35, size.height * 1.35, 1]}
            renderOrder={-1}
          />
          <mesh
            geometry={cloth}
            material={materials.cloth}
            position={[0, top - size.height / 2, 0.01]}
            scale={[size.width, size.height, 1]}
          />
        </>
      )}
    </group>
  );
}

interface DriveProps {
  state: RefObject<RailState>;
  count: number;
  onFocus: (index: number) => void;
}

function Drive({ state, count, onFocus }: DriveProps) {
  const focused = useRef(-1);
  useFrame((_, delta) => {
    const rail = state.current;
    const dt = Math.min(delta, 1 / 30);
    if (!rail.dragging) {
      rail.target ??= settle(rail.at, rail.speed, count);
      rail.speed += (90 * (rail.target - rail.at) - 17 * rail.speed) * dt;
      rail.at += rail.speed * dt;
    }
    const nearest = Math.max(0, Math.min(count - 1, Math.round(rail.at)));
    if (nearest !== focused.current) {
      focused.current = nearest;
      onFocus(nearest);
    }
  });
  return null;
}

function Framing() {
  const { camera, size } = useThree();
  useEffect(() => {
    const tall = size.width / size.height < 0.8;
    const y = tall ? 0.5 : 0.32;
    camera.position.set(0, y, tall ? 8.4 : 7.6);
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

interface Props {
  items: StoredItem[];
  images: Map<string, string>;
  state: RefObject<RailState>;
  onFocus: (index: number) => void;
  active: boolean;
  calm: boolean;
}

export default function Rail({ items, images, state, onFocus, active, calm }: Props) {
  const pointer = useRef(new THREE.Vector2());
  useEffect(() => {
    if (calm) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pointer.current.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    };
    addEventListener('pointermove', move, { passive: true });
    return () => removeEventListener('pointermove', move);
  }, [calm]);

  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 32, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      aria-hidden
    >
      <Framing />
      <Lighting />
      <Drive state={state} count={items.length} onFocus={onFocus} />
      <Pole />
      {items.map((item, index) => {
        const url = images.get(item.id);
        if (url === undefined) return null;
        return (
          <Garment key={item.id} item={item} url={url} index={index} state={state} pointer={pointer} calm={calm} />
        );
      })}
    </Canvas>
  );
}
