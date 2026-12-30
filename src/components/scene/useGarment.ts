import { useEffect, useMemo, useState } from 'react';
import type { Texture } from 'three';
import { garmentMaterial, loadTexture, shadowMaterial } from './garment';

export function useGarment(url: string, fabric: string) {
  const [map, setMap] = useState<Texture>();

  useEffect(() => {
    let live = true;
    loadTexture(url).then(
      (texture) => live && setMap(texture),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [url]);

  const materials = useMemo(
    () => (map ? { cloth: garmentMaterial(map, fabric), shadow: shadowMaterial(map) } : null),
    [map, fabric],
  );
  useEffect(
    () => () => {
      materials?.cloth.dispose();
      materials?.shadow.dispose();
    },
    [materials],
  );

  return { map, materials };
}
