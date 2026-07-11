import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface StylizedCharacterProps {
  seed?: string;
  gender?: string;
  pose?: 'standing' | 'sitting' | 'lying';
  lookAtCamera?: boolean;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

function pick(arr: string[], idx: number): string {
  return arr[idx % arr.length];
}

export function StylizedCharacter({
  seed = 'patient',
  gender,
  pose = 'sitting',
  lookAtCamera = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}: StylizedCharacterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  const palette = useMemo(() => {
    const h = hashString(seed);
    const tops = ['#b8a890', '#8fa8b8', '#b8a0a0', '#a0b8a0', '#c8b898', '#98a8c8'];
    const pants = ['#4a4035', '#3a4a55', '#554a3a', '#4a3a45', '#3a5540'];
    const hairs = ['#3a2a1f', '#5a4a35', '#2a2a2a', '#6a5a45', '#4a3020'];
    const skins = ['#e4b896', '#d4a080', '#f5c8a0', '#c89870'];
    return {
      top: pick(tops, h),
      pants: pick(pants, h + 1),
      hair: pick(hairs, h + 2),
      skin: pick(skins, h + 3),
    };
  }, [seed]);

  useFrame((state) => {
    if (lookAtCamera && headRef.current && groupRef.current) {
      const camPos = state.camera.position;
      const headPos = new THREE.Vector3();
      headRef.current.getWorldPosition(headPos);
      const dx = camPos.x - headPos.x;
      const dz = camPos.z - headPos.z;

      // 世界坐标系中的目标角度
      let worldYaw = Math.atan2(dx, dz);

      // group 的当前朝向（归一化到 [-π, π]）
      let groupYaw = groupRef.current.rotation.y;
      while (groupYaw > Math.PI) groupYaw -= Math.PI * 2;
      while (groupYaw < -Math.PI) groupYaw += Math.PI * 2;

      // 局部坐标系中的目标角度
      let localYaw = worldYaw - groupYaw;
      while (localYaw > Math.PI) localYaw -= Math.PI * 2;
      while (localYaw < -Math.PI) localYaw += Math.PI * 2;

      const limit = Math.PI / 3.6;
      localYaw = Math.max(-limit, Math.min(limit, localYaw));

      const cur = headRef.current.rotation.y;
      headRef.current.rotation.y = cur + (localYaw - cur) * 0.15;
    }
  });

  const isSitting = pose === 'sitting';
  const isLying = pose === 'lying';
  const sitY = isSitting ? -0.2 : 0;

  if (isLying) {
    // 躺姿：整个人水平放置，头在 +z 方向
    return (
      <group ref={groupRef} position={position} rotation={rotation} scale={scale}>
        {/* 身体躯干（水平） */}
        <group position={[0, 0.78, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.38, 0.52, 0.22]} />
            <meshStandardMaterial color={palette.top} />
          </mesh>
        </group>

        {/* 下半身（水平） */}
        <group position={[0, 0.78, 0.55]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.36, 0.48, 0.2]} />
            <meshStandardMaterial color={palette.pants} />
          </mesh>
        </group>

        {/* 头部组 */}
        <group ref={headRef} position={[0, 0.95, -0.28]}>
          <mesh>
            <sphereGeometry args={[0.16, 16, 16]} />
            <meshStandardMaterial color={palette.skin} />
          </mesh>
          {gender === '女' ? (
            <>
              <mesh position={[0, -0.04, -0.08]}>
                <boxGeometry args={[0.34, 0.32, 0.16]} />
                <meshStandardMaterial color={palette.hair} />
              </mesh>
              <mesh position={[0, 0.06, 0]}>
                <sphereGeometry args={[0.168, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
                <meshStandardMaterial color={palette.hair} />
              </mesh>
            </>
          ) : (
            <mesh position={[0, 0.06, 0]}>
              <sphereGeometry args={[0.165, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              <meshStandardMaterial color={palette.hair} />
            </mesh>
          )}
          {/* 闭眼（躺着） */}
          <mesh position={[-0.05, 0.02, 0.14]}>
            <boxGeometry args={[0.04, 0.008, 0.01]} />
            <meshStandardMaterial color="#2a2a2a" />
          </mesh>
          <mesh position={[0.05, 0.02, 0.14]}>
            <boxGeometry args={[0.04, 0.008, 0.01]} />
            <meshStandardMaterial color="#2a2a2a" />
          </mesh>
        </group>

        {/* 手臂（放在身体两侧） */}
        <mesh position={[-0.26, 0.78, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <capsuleGeometry args={[0.055, 0.38, 4, 8]} />
          <meshStandardMaterial color={palette.top} />
        </mesh>
        <mesh position={[0.26, 0.78, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <capsuleGeometry args={[0.055, 0.38, 4, 8]} />
          <meshStandardMaterial color={palette.top} />
        </mesh>

        {/* 腿（伸直） */}
        <mesh position={[-0.1, 0.78, 0.65]} rotation={[Math.PI / 2, 0, 0]}>
          <capsuleGeometry args={[0.065, 0.5, 4, 8]} />
          <meshStandardMaterial color={palette.pants} />
        </mesh>
        <mesh position={[0.1, 0.78, 0.65]} rotation={[Math.PI / 2, 0, 0]}>
          <capsuleGeometry args={[0.065, 0.5, 4, 8]} />
          <meshStandardMaterial color={palette.pants} />
        </mesh>
      </group>
    );
  }

  return (
    <group ref={groupRef} position={position} rotation={rotation} scale={scale}>
      {/* 身体 */}
      <group position={[0, sitY + 0.95, 0]}>
        {/* 躯干 */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.38, 0.5, 0.22]} />
          <meshStandardMaterial color={palette.top} />
        </mesh>
        {/* 裤子/下半身 */}
        <mesh position={[0, isSitting ? -0.15 : -0.45, isSitting ? 0.12 : 0]}>
          <boxGeometry args={[0.36, isSitting ? 0.28 : 0.5, 0.2]} />
          <meshStandardMaterial color={palette.pants} />
        </mesh>
      </group>

      {/* 头部组（可旋转） */}
      <group ref={headRef} position={[0, sitY + 1.28, 0]}>
        {/* 头 */}
        <mesh>
          <sphereGeometry args={[0.16, 16, 16]} />
          <meshStandardMaterial color={palette.skin} />
        </mesh>
        {/* 头发（区分男女） */}
        {gender === '女' ? (
          <>
            {/* 女性长发后披 */}
            <mesh position={[0, -0.04, -0.08]}>
              <boxGeometry args={[0.34, 0.32, 0.16]} />
              <meshStandardMaterial color={palette.hair} />
            </mesh>
            {/* 头顶 */}
            <mesh position={[0, 0.06, 0]}>
              <sphereGeometry args={[0.168, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              <meshStandardMaterial color={palette.hair} />
            </mesh>
          </>
        ) : (
          <mesh position={[0, 0.06, 0]}>
            <sphereGeometry args={[0.165, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color={palette.hair} />
          </mesh>
        )}
        {/* 眼睛 */}
        <mesh position={[-0.05, 0.02, 0.14]}>
          <sphereGeometry args={[0.025, 8, 8]} />
          <meshStandardMaterial color="#2a2a2a" />
        </mesh>
        <mesh position={[0.05, 0.02, 0.14]}>
          <sphereGeometry args={[0.025, 8, 8]} />
          <meshStandardMaterial color="#2a2a2a" />
        </mesh>
      </group>

      {/* 手臂 */}
      <mesh position={[-0.26, sitY + 0.9, 0]}>
        <capsuleGeometry args={[0.055, 0.38, 4, 8]} />
        <meshStandardMaterial color={palette.top} />
      </mesh>
      <mesh position={[0.26, sitY + 0.9, 0]}>
        <capsuleGeometry args={[0.055, 0.38, 4, 8]} />
        <meshStandardMaterial color={palette.top} />
      </mesh>

      {/* 腿 */}
      <mesh position={[-0.1, isSitting ? 0.25 : 0.25, isSitting ? 0.15 : 0]}>
        <capsuleGeometry args={[0.065, isSitting ? 0.28 : 0.5, 4, 8]} />
        <meshStandardMaterial color={palette.pants} />
      </mesh>
      <mesh position={[0.1, isSitting ? 0.25 : 0.25, isSitting ? 0.15 : 0]}>
        <capsuleGeometry args={[0.065, isSitting ? 0.28 : 0.5, 4, 8]} />
        <meshStandardMaterial color={palette.pants} />
      </mesh>
    </group>
  );
}
