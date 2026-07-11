import { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import { StylizedCharacter } from './StylizedCharacter';
import * as THREE from 'three';
import type { OutpatientRecord } from '../../types';

export const ROOM_BACK_Z = -4;
export const ROOM_FRONT_Z = 0;
export const WORLD_LEFT_X = -1.25;
export const WORLD_RIGHT_X = 1.25;
export const DOOR_HALF_WIDTH = 0.45;

export const DESK_POS: [number, number, number] = [-0.75, 0, -2.5];
export const DOCTOR_CHAIR_POS: [number, number, number] = [-0.75, 0, -3.1];
export const PATIENT_CHAIR_POS: [number, number, number] = [-0.75, 0.15, -1.8];

export interface WallCollider { x: number; z: number; w: number; d: number; }

export const POLYCLINIC_COLLIDERS: WallCollider[] = [
  { x: 0, z: ROOM_BACK_Z - 0.1, w: WORLD_RIGHT_X - WORLD_LEFT_X + 1, d: 0.2 },
  { x: WORLD_LEFT_X - 0.1, z: (ROOM_BACK_Z + ROOM_FRONT_Z) / 2, w: 0.2, d: ROOM_FRONT_Z - ROOM_BACK_Z + 1 },
  { x: WORLD_RIGHT_X + 0.1, z: (ROOM_BACK_Z + ROOM_FRONT_Z) / 2, w: 0.2, d: ROOM_FRONT_Z - ROOM_BACK_Z + 1 },
  { x: (WORLD_LEFT_X + 0.15) / 2, z: ROOM_FRONT_Z + 0.1, w: 0.15 - WORLD_LEFT_X + 1, d: 0.2 },
  { x: (1.05 + WORLD_RIGHT_X) / 2, z: ROOM_FRONT_Z + 0.1, w: WORLD_RIGHT_X - 1.05 + 1, d: 0.2 },
];

const PALETTE = {
  floor: '#d0a878', floorPlank: '#c19565', floorSeam: '#6a4a32',
  wall: '#f4ecd8', wallLow: '#d4b28a', wallTrim: '#f7ecd4',
  ceiling: '#fbf3dd', trim: '#c89060',
  wood: '#9a7648', woodDark: '#563a20', leather: '#3a2820',
  plant: '#486b3a', pot: '#8a5a32', brass: '#c89a54',
  rugRed: '#8a3628', accent: '#d65d2f',
};

/* ───────── Lighting ───────── */
function Lighting() {
  return (
    <>
      <ambientLight intensity={0.35} />
      <hemisphereLight args={['#fbf3dd', '#d0a878', 0.5]} />
      <directionalLight
        position={[3, 6, 2]}
        intensity={0.8}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-far={30}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      <directionalLight position={[-2, 4, -4]} intensity={0.3} />
      <pointLight position={[0, 2.8, ROOM_BACK_Z + 2]} intensity={0.25} distance={8} />
    </>
  );
}

/* ───────── Floor (60×60cm tiles) ───────── */
function Floor() {
  const tileSize = 0.6;
  const gap = 0.02;
  const tilesX = 4;
  const tilesZ = 6;
  const startX = WORLD_LEFT_X + (WORLD_RIGHT_X - WORLD_LEFT_X - (tilesX * tileSize + (tilesX - 1) * gap)) / 2;
  const startZ = ROOM_BACK_Z + (ROOM_FRONT_Z - ROOM_BACK_Z - (tilesZ * tileSize + (tilesZ - 1) * gap)) / 2;

  return (
    <group>
      {/* grout base */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (ROOM_BACK_Z + ROOM_FRONT_Z) / 2]} receiveShadow>
        <planeGeometry args={[WORLD_RIGHT_X - WORLD_LEFT_X, ROOM_FRONT_Z - ROOM_BACK_Z]} />
        <meshStandardMaterial color="#c8c4bc" />
      </mesh>
      {/* tiles */}
      {Array.from({ length: tilesX }).map((_, xi) =>
        Array.from({ length: tilesZ }).map((_, zi) => (
          <mesh
            key={`${xi}-${zi}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[
              startX + xi * (tileSize + gap) + tileSize / 2,
              0.005,
              startZ + zi * (tileSize + gap) + tileSize / 2,
            ]}
            receiveShadow
          >
            <planeGeometry args={[tileSize, tileSize]} />
            <meshStandardMaterial color={(xi + zi) % 2 === 0 ? '#f0ece4' : '#eae6de'} />
          </mesh>
        ))
      )}
    </group>
  );
}

/* ───────── Walls ───────── */
function Walls() {
  const h = 2.9;
  const thickness = 0.15;
  return (
    <group>
      {/* Back wall */}
      <mesh position={[0, h / 2, ROOM_BACK_Z - thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[WORLD_RIGHT_X - WORLD_LEFT_X, h, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      {/* Left wall */}
      <mesh position={[WORLD_LEFT_X - thickness / 2, h / 2, (ROOM_BACK_Z + ROOM_FRONT_Z) / 2]} castShadow receiveShadow>
        <boxGeometry args={[thickness, h, ROOM_FRONT_Z - ROOM_BACK_Z]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      {/* Right wall */}
      <mesh position={[WORLD_RIGHT_X + thickness / 2, h / 2, (ROOM_BACK_Z + ROOM_FRONT_Z) / 2]} castShadow receiveShadow>
        <boxGeometry args={[thickness, h, ROOM_FRONT_Z - ROOM_BACK_Z]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      {/* Front wall (split around door at x=0.6) */}
      <mesh position={[(WORLD_LEFT_X + 0.15) / 2, h / 2, ROOM_FRONT_Z + thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[0.15 - WORLD_LEFT_X, h, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      <mesh position={[(1.05 + WORLD_RIGHT_X) / 2, h / 2, ROOM_FRONT_Z + thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[WORLD_RIGHT_X - 1.05, h, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      {/* Door header (wall above door) */}
      <mesh position={[0.6, 2.55, ROOM_FRONT_Z + thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[DOOR_HALF_WIDTH * 2, 0.7, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>

      {/* Baseboard */}
      {[
        [0, 0.08, ROOM_BACK_Z - thickness / 2 - 0.02, WORLD_RIGHT_X - WORLD_LEFT_X, 0.16, 0.04],
        [(WORLD_LEFT_X + 0.15) / 2, 0.08, ROOM_FRONT_Z + thickness / 2 + 0.02, 0.15 - WORLD_LEFT_X, 0.16, 0.04],
        [(1.05 + WORLD_RIGHT_X) / 2, 0.08, ROOM_FRONT_Z + thickness / 2 + 0.02, WORLD_RIGHT_X - 1.05, 0.16, 0.04],
        [WORLD_LEFT_X - thickness / 2 - 0.02, 0.08, (ROOM_BACK_Z + ROOM_FRONT_Z) / 2, 0.04, 0.16, ROOM_FRONT_Z - ROOM_BACK_Z],
        [WORLD_RIGHT_X + thickness / 2 + 0.02, 0.08, (ROOM_BACK_Z + ROOM_FRONT_Z) / 2, 0.04, 0.16, ROOM_FRONT_Z - ROOM_BACK_Z],
      ].map((p, i) => (
        <mesh key={i} position={[p[0], p[1], p[2]]}>
          <boxGeometry args={[p[3], p[4], p[5]]} />
          <meshStandardMaterial color={PALETTE.trim} />
        </mesh>
      ))}
    </group>
  );
}

/* ───────── Window ───────── */
function Window() {
  return (
    <group position={[-0.4, 1.2, ROOM_BACK_Z - 0.1]}>
      {/* Frame */}
      <mesh>
        <boxGeometry args={[0.8, 1.2, 0.1]} />
        <meshStandardMaterial color={PALETTE.wood} />
      </mesh>
      {/* Glass */}
      <mesh position={[0, 0, -0.02]}>
        <boxGeometry args={[0.6, 1.0, 0.02]} />
        <meshStandardMaterial color="#a8d8ea" transparent opacity={0.35} />
      </mesh>
      {/* Outdoor backdrop */}
      <mesh position={[0, 0, -0.5]}>
        <planeGeometry args={[2, 1.5]} />
        <meshBasicMaterial color="#87CEEB" />
      </mesh>
      <mesh position={[0.2, -0.5, -0.5]}>
        <planeGeometry args={[1.5, 0.6]} />
        <meshBasicMaterial color="#5a8a4a" />
      </mesh>
    </group>
  );
}

/* ───────── Monitor Screen Content ───────── */
function useMonitorTexture(
  record: OutpatientRecord | null | undefined,
  patientName?: string,
  patientGender?: string,
  patientAge?: number,
) {
  return useMemo(() => {
    const W = 1024;
    const H = 640;
    const BEZEL = 28;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Black bezel (entire canvas background)
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, W, H);

    // White screen area
    const sx = BEZEL;
    const sy = BEZEL;
    const sw = W - BEZEL * 2;
    const sh = H - BEZEL * 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx, sy, sw, sh);

    // Title
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('门诊电子病历系统', W / 2, sy + 36);

    // Patient info
    const genderText =
      patientGender === 'male' || patientGender === '男'
        ? '男'
        : patientGender === 'female' || patientGender === '女'
          ? '女'
          : '—';
    const ageText = patientAge ? `${patientAge}岁` : '—';
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 48px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${patientName || '—'}    ${genderText}    ${ageText}`, W / 2, sy + 130);

    // Chief complaint
    const chief = record?.chief_complaint;
    if (chief) {
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 72px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      // Word wrap for chief complaint
      const maxTextWidth = sw - 80;
      let remaining = '主诉：' + chief;
      let lineY = sy + 240;
      const lineHeight = 90;

      while (remaining.length > 0 && lineY + lineHeight <= sy + sh - 20) {
        let fit = remaining.length;
        while (fit > 0 && ctx.measureText(remaining.slice(0, fit)).width > maxTextWidth) {
          fit--;
        }
        if (fit === 0) fit = 1;
        ctx.fillText(remaining.slice(0, fit), W / 2, lineY);
        remaining = remaining.slice(fit);
        lineY += lineHeight;
      }
    } else {
      ctx.fillStyle = '#9ca3af';
      ctx.font = 'bold 64px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('主诉：暂无', W / 2, sy + 280);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }, [record, patientName, patientGender, patientAge]);
}

/* ───────── Doctor Desk ───────── */
function DoctorDesk({
  patientName,
  patientGender,
  patientAge,
  outpatientRecord,
}: {
  patientName?: string;
  patientGender?: string;
  patientAge?: number;
  outpatientRecord?: OutpatientRecord | null;
}) {
  const topY = 0.67; // 桌面中心，顶部在 0.70
  const texture = useMonitorTexture(outpatientRecord, patientName, patientGender, patientAge);
  return (
    <group position={DESK_POS}>
      {/* Table top */}
      <RoundedBox args={[1.2, 0.06, 0.6]} radius={0.01} position={[0, topY, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.wood} />
      </RoundedBox>
      {/* Legs */}
      {([[-0.5, 0.335, -0.2], [0.5, 0.335, -0.2], [-0.5, 0.335, 0.2], [0.5, 0.335, 0.2]] as const).map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.05, 0.67, 0.05]} />
          <meshStandardMaterial color={PALETTE.woodDark} />
        </mesh>
      ))}
      {/* Keyboard */}
      <mesh position={[0.05, 0.705, -0.08]} castShadow receiveShadow>
        <boxGeometry args={[0.28, 0.015, 0.10]} />
        <meshStandardMaterial color="#1a1a1a" />
      </mesh>
      {/* Mouse */}
      <mesh position={[-0.14, 0.705, -0.08]} castShadow receiveShadow scale={[1, 0.55, 1.5]}>
        <sphereGeometry args={[0.022, 16, 16]} />
        <meshStandardMaterial color="#1a1a1a" />
      </mesh>
      {/* Monitor */}
      <group position={[-0.35, topY + 0.23, 0]} rotation={[0, 2.25 + Math.PI / 6, 0]}>
        {/* 屏幕背板 */}
        <mesh>
          <boxGeometry args={[0.35, 0.22, 0.02]} />
          <meshStandardMaterial color="#0a0a0a" />
        </mesh>
        {/* 屏幕显示面 */}
        <mesh position={[0, 0, 0.011]}>
          <planeGeometry args={[0.33, 0.20]} />
          {texture ? (
            <meshBasicMaterial map={texture} />
          ) : (
            <meshBasicMaterial color="#0a0a0a" />
          )}
        </mesh>
        {/* 支架 */}
        <mesh position={[0, -0.14, 0.015]}>
          <cylinderGeometry args={[0.03, 0.04, 0.06, 8]} />
          <meshStandardMaterial color="#333" />
        </mesh>
        {/* 底座托盘（圆形，放在桌面上，底面高 0.70） */}
        <mesh position={[0, -0.185, 0]}>
          <cylinderGeometry args={[0.08, 0.10, 0.03, 16]} />
          <meshStandardMaterial color="#2a2a2a" />
        </mesh>
      </group>
    </group>
  );
}

/* ───────── Doctor Chair ───────── */
function DoctorChair() {
  return (
    <group position={DOCTOR_CHAIR_POS} rotation={[0, 0, 0]}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.35, 0.4, 0.35]} />
        <meshStandardMaterial color={PALETTE.leather} />
      </mesh>
      <mesh position={[0, 0.45, -0.18]} castShadow>
        <boxGeometry args={[0.35, 0.45, 0.06]} />
        <meshStandardMaterial color={PALETTE.leather} />
      </mesh>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.12, 8]} />
        <meshStandardMaterial color="#555" />
      </mesh>
    </group>
  );
}

/* ───────── Patient Chair ───────── */
function PatientChair() {
  return (
    <group position={PATIENT_CHAIR_POS}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.4, 0.4, 0.4]} />
        <meshStandardMaterial color="#7a8a9a" />
      </mesh>
      <mesh position={[0, 0.45, 0.18]} castShadow>
        <boxGeometry args={[0.4, 0.45, 0.06]} />
        <meshStandardMaterial color="#7a8a9a" />
      </mesh>
      <mesh position={[0, -0.075, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.15, 8]} />
        <meshStandardMaterial color="#555" />
      </mesh>
    </group>
  );
}

/* ───────── Examination Bed ───────── */
const EXAMINATION_BED_POS: [number, number, number] = [0.9, 0, -2.9];

function ExaminationBed() {
  const legH = 0.65;
  const frameThick = 0.05;
  const mattressThick = 0.05;
  const frameY = legH + frameThick / 2; // 0.675
  const mattressY = frameY + frameThick / 2 + mattressThick / 2; // 0.725

  const legX = 0.6 / 2 - 0.04; // 0.26
  const legZ = 2.0 / 2 - 0.08; // 0.92

  return (
    <group position={EXAMINATION_BED_POS}>
      {/* Legs */}
      {([
        [-legX, legH / 2, -legZ],
        [legX, legH / 2, -legZ],
        [-legX, legH / 2, legZ],
        [legX, legH / 2, legZ],
      ] as const).map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.04, legH, 0.04]} />
          <meshStandardMaterial color="#a0a0a0" />
        </mesh>
      ))}

      {/* Bed frame (base board) */}
      <mesh position={[0, frameY, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.60, frameThick, 2.0]} />
        <meshStandardMaterial color="#e8e8e8" />
      </mesh>

      {/* Mattress */}
      <mesh position={[0, mattressY, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.58, mattressThick, 1.95]} />
        <meshStandardMaterial color="#f0f4f8" />
      </mesh>

      {/* Blue medical sheet */}
      <mesh position={[0, mattressY + mattressThick / 2 + 0.006, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.59, 0.012, 1.96]} />
        <meshStandardMaterial color="#87b8e0" />
      </mesh>

      {/* Pillow */}
      <mesh position={[0, mattressY + mattressThick / 2 + 0.03, -0.82]} castShadow>
        <boxGeometry args={[0.38, 0.06, 0.22]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>

    </group>
  );
}

/* ───────── Door ───────── */
function Door() {
  return (
    <group position={[0.6, 1.1, ROOM_FRONT_Z - 0.05]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[DOOR_HALF_WIDTH * 2, 2.2, 0.08]} />
        <meshStandardMaterial color={PALETTE.wood} />
      </mesh>
      {/* Handle */}
      <mesh position={[-0.3, 0, -0.06]}>
        <sphereGeometry args={[0.03, 8, 8]} />
        <meshStandardMaterial color={PALETTE.brass} />
      </mesh>
      {/* Glass panel on door */}
      <mesh position={[0, 0.3, -0.02]}>
        <boxGeometry args={[0.4, 0.6, 0.02]} />
        <meshStandardMaterial color="#a8d8ea" transparent opacity={0.4} />
      </mesh>
    </group>
  );
}

/* ───────── Ceiling ───────── */
function Ceiling() {
  return (
    <mesh position={[0, 2.9, (ROOM_BACK_Z + ROOM_FRONT_Z) / 2]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[WORLD_RIGHT_X - WORLD_LEFT_X + 1, ROOM_FRONT_Z - ROOM_BACK_Z + 1]} />
      <meshStandardMaterial color={PALETTE.ceiling} />
    </mesh>
  );
}

/* ───────── Main Scene ───────── */
interface ClinicSceneProps {
  patientName?: string;
  patientGender?: string;
  patientAge?: number;
  outpatientRecord?: OutpatientRecord | null;
}

export default function ClinicScene({ patientName, patientGender, patientAge, outpatientRecord }: ClinicSceneProps) {
  const seed = useMemo(() => {
    return patientName ? `${patientName}-${patientGender}-${patientAge}` : 'default-patient';
  }, [patientName, patientGender, patientAge]);

  return (
    <>
      <Lighting />
      <Floor />
      <Ceiling />
      <Walls />
      <Window />
      <DoctorDesk
        patientName={patientName}
        patientGender={patientGender}
        patientAge={patientAge}
        outpatientRecord={outpatientRecord}
      />
      <DoctorChair />
      <PatientChair />
      <ExaminationBed />
      <Door />
      <StylizedCharacter
        seed={seed}
        gender={patientGender}
        pose="sitting"
        lookAtCamera
        position={PATIENT_CHAIR_POS}
        rotation={[0, Math.PI, 0]}
        scale={0.85}
      />
    </>
  );
}
