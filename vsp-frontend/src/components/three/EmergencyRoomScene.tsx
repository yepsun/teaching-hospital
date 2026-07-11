import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { StylizedCharacter } from './StylizedCharacter';
import * as THREE from 'three';
import type { Vitals } from '../../types';

export const ER_ROOM_BACK_Z = -4;
export const ER_ROOM_FRONT_Z = 0;
export const ER_WORLD_LEFT_X = -1.6;
export const ER_WORLD_RIGHT_X = 1.6;

const PALETTE = {
  floor: '#a8b8c8',
  floorTile: '#9aadbf',
  floorSeam: '#7a8fa0',
  wall: '#dce4ec',
  wallLow: '#c8d4e0',
  ceiling: '#e8eef4',
  trim: '#8a9aa8',
  bedFrame: '#c0c8d0',
  mattress: '#f0f4f8',
  sheet: '#87b8e0',
  pillow: '#ffffff',
  monitorCase: '#2a2a2a',
  monitorScreen: '#0a1a0a',
  ecgLine: '#00ff66',
  ecgGrid: '#1a3a1a',
  ivPole: '#b0b8c0',
  ivBag: '#e8f4fc',
  cabinet: '#6a8aaa',
  curtain: '#a8c8e8',
  curtainRod: '#8899a8',
};

/* ───────── Lighting ───────── */
function Lighting() {
  return (
    <>
      <ambientLight intensity={0.45} />
      <hemisphereLight args={['#e8eef4', '#a8b8c8', 0.4]} />
      <directionalLight
        position={[3, 6, 2]}
        intensity={0.7}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-far={30}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      <directionalLight position={[-2, 4, -4]} intensity={0.25} />
      <pointLight position={[0, 2.8, ER_ROOM_BACK_Z + 2]} intensity={0.3} distance={8} color="#c8d8e8" />
      {/* 手术灯/检查灯 */}
      <spotLight
        position={[0, 2.6, -1.5]}
        angle={0.6}
        penumbra={0.5}
        intensity={0.8}
        castShadow
        color="#f0f8ff"
        target-position={[0, 0.8, -1.5]}
      />
    </>
  );
}

/* ───────── Floor ───────── */
function Floor() {
  const tileSize = 0.8;
  const gap = 0.02;
  const tilesX = 4;
  const tilesZ = 5;
  const startX = ER_WORLD_LEFT_X + (ER_WORLD_RIGHT_X - ER_WORLD_LEFT_X - (tilesX * tileSize + (tilesX - 1) * gap)) / 2;
  const startZ = ER_ROOM_BACK_Z + (ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z - (tilesZ * tileSize + (tilesZ - 1) * gap)) / 2;

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (ER_ROOM_BACK_Z + ER_ROOM_FRONT_Z) / 2]} receiveShadow>
        <planeGeometry args={[ER_WORLD_RIGHT_X - ER_WORLD_LEFT_X, ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z]} />
        <meshStandardMaterial color={PALETTE.floorSeam} />
      </mesh>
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
            <meshStandardMaterial color={(xi + zi) % 2 === 0 ? PALETTE.floor : PALETTE.floorTile} />
          </mesh>
        ))
      )}
    </group>
  );
}

/* ───────── Walls ───────── */
function Walls() {
  const h = 3.0;
  const thickness = 0.15;
  const doorX = 0.8;
  const doorW = 0.9;
  const doorLeft = doorX - doorW / 2;
  const doorRight = doorX + doorW / 2;
  const roomW = ER_WORLD_RIGHT_X - ER_WORLD_LEFT_X;
  return (
    <group>
      {/* Back wall - left of door */}
      <mesh position={[ER_WORLD_LEFT_X + (doorLeft - ER_WORLD_LEFT_X) / 2, h / 2, ER_ROOM_BACK_Z - thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[doorLeft - ER_WORLD_LEFT_X, h, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      {/* Back wall - right of door */}
      <mesh position={[doorRight + (ER_WORLD_RIGHT_X - doorRight) / 2, h / 2, ER_ROOM_BACK_Z - thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[ER_WORLD_RIGHT_X - doorRight, h, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      <mesh position={[ER_WORLD_LEFT_X - thickness / 2, h / 2, (ER_ROOM_BACK_Z + ER_ROOM_FRONT_Z) / 2]} castShadow receiveShadow>
        <boxGeometry args={[thickness, h, ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      <mesh position={[ER_WORLD_RIGHT_X + thickness / 2, h / 2, (ER_ROOM_BACK_Z + ER_ROOM_FRONT_Z) / 2]} castShadow receiveShadow>
        <boxGeometry args={[thickness, h, ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      <mesh position={[0, h / 2, ER_ROOM_FRONT_Z + thickness / 2]} castShadow receiveShadow>
        <boxGeometry args={[roomW, h, thickness]} />
        <meshStandardMaterial color={PALETTE.wall} />
      </mesh>
      {/* Baseboard */}
      {[
        [ER_WORLD_LEFT_X + (doorLeft - ER_WORLD_LEFT_X) / 2, 0.08, ER_ROOM_BACK_Z - thickness / 2 - 0.02, doorLeft - ER_WORLD_LEFT_X, 0.16, 0.04],
        [doorRight + (ER_WORLD_RIGHT_X - doorRight) / 2, 0.08, ER_ROOM_BACK_Z - thickness / 2 - 0.02, ER_WORLD_RIGHT_X - doorRight, 0.16, 0.04],
        [0, 0.08, ER_ROOM_FRONT_Z + thickness / 2 + 0.02, roomW, 0.16, 0.04],
        [ER_WORLD_LEFT_X - thickness / 2 - 0.02, 0.08, (ER_ROOM_BACK_Z + ER_ROOM_FRONT_Z) / 2, 0.04, 0.16, ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z],
        [ER_WORLD_RIGHT_X + thickness / 2 + 0.02, 0.08, (ER_ROOM_BACK_Z + ER_ROOM_FRONT_Z) / 2, 0.04, 0.16, ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z],
      ].map((p, i) => (
        <mesh key={i} position={[p[0], p[1], p[2]]}>
          <boxGeometry args={[p[3], p[4], p[5]]} />
          <meshStandardMaterial color={PALETTE.trim} />
        </mesh>
      ))}
    </group>
  );
}

/* ───────── Ceiling ───────── */
function Ceiling() {
  return (
    <mesh position={[0, 3.0, (ER_ROOM_BACK_Z + ER_ROOM_FRONT_Z) / 2]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[ER_WORLD_RIGHT_X - ER_WORLD_LEFT_X + 1, ER_ROOM_FRONT_Z - ER_ROOM_BACK_Z + 1]} />
      <meshStandardMaterial color={PALETTE.ceiling} />
    </mesh>
  );
}

/* ───────── Hospital Bed ───────── */
const BED_POS: [number, number, number] = [0, 0, -1.8];

function HospitalBed() {
  const legH = 0.55;
  const frameThick = 0.06;
  const mattressThick = 0.08;
  const frameY = legH + frameThick / 2;
  const mattressY = frameY + frameThick / 2 + mattressThick / 2;

  const legX = 0.7 / 2 - 0.05;
  const legZ = 2.0 / 2 - 0.06;

  return (
    <group position={BED_POS} rotation={[0, Math.PI, 0]}>
      {/* Legs with wheels */}
      {([
        [-legX, legH / 2, -legZ],
        [legX, legH / 2, -legZ],
        [-legX, legH / 2, legZ],
        [legX, legH / 2, legZ],
      ] as const).map((p, i) => (
        <group key={i} position={p}>
          <mesh castShadow>
            <boxGeometry args={[0.05, legH, 0.05]} />
            <meshStandardMaterial color="#9098a0" />
          </mesh>
          <mesh position={[0, -legH / 2 - 0.03, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 0.06, 8]} />
            <meshStandardMaterial color="#606870" />
          </mesh>
        </group>
      ))}

      {/* Bed frame */}
      <mesh position={[0, frameY, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.70, frameThick, 2.0]} />
        <meshStandardMaterial color={PALETTE.bedFrame} />
      </mesh>

      {/* Side rails */}
      {[-0.38, 0.38].map((x, i) => (
        <group key={`rail-${i}`} position={[x, mattressY + 0.15, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.03, 0.04, 1.6]} />
            <meshStandardMaterial color="#b0b8c0" />
          </mesh>
          {/* Rail posts */}
          {[-0.7, 0.7].map((z, j) => (
            <mesh key={j} position={[0, -0.12, z]} castShadow>
              <boxGeometry args={[0.03, 0.24, 0.03]} />
              <meshStandardMaterial color="#b0b8c0" />
            </mesh>
          ))}
        </group>
      ))}

      {/* Headboard */}
      <mesh position={[0, mattressY + 0.25, -1.0]} castShadow>
        <boxGeometry args={[0.72, 0.35, 0.04]} />
        <meshStandardMaterial color={PALETTE.bedFrame} />
      </mesh>

      {/* Mattress */}
      <mesh position={[0, mattressY, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.66, mattressThick, 1.95]} />
        <meshStandardMaterial color={PALETTE.mattress} />
      </mesh>

      {/* Blue medical sheet */}
      <mesh position={[0, mattressY + mattressThick / 2 + 0.008, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.67, 0.016, 1.96]} />
        <meshStandardMaterial color={PALETTE.sheet} />
      </mesh>

      {/* Pillow */}
      <mesh position={[0, mattressY + mattressThick / 2 + 0.035, -0.78]} castShadow>
        <boxGeometry args={[0.40, 0.07, 0.26]} />
        <meshStandardMaterial color={PALETTE.pillow} />
      </mesh>
    </group>
  );
}

/* ───────── IV Stand ───────── */
function IVStand() {
  return (
    <group position={[-0.85, 0, -1.2]}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 1.8, 8]} />
        <meshStandardMaterial color={PALETTE.ivPole} />
      </mesh>
      {/* Base */}
      <mesh position={[0, 0.03, 0]} castShadow>
        <cylinderGeometry args={[0.005, 0.18, 0.06, 4]} />
        <meshStandardMaterial color={PALETTE.ivPole} />
      </mesh>
      {/* Hook arm */}
      <mesh position={[0, 1.78, 0]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.35, 8]} />
        <meshStandardMaterial color={PALETTE.ivPole} />
      </mesh>
      {/* IV bag */}
      <mesh position={[0.08, 1.55, 0]} castShadow>
        <boxGeometry args={[0.12, 0.18, 0.04]} />
        <meshStandardMaterial color={PALETTE.ivBag} transparent opacity={0.7} />
      </mesh>
      {/* Drip tube */}
      <mesh position={[0.08, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.005, 0.005, 0.6, 4]} />
        <meshStandardMaterial color="#d0e0f0" transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

/* ───────── Door ───────── */
function Door() {
  return (
    <group position={[0.8, 0, -3.99]}>
      {/* Frame left */}
      <mesh position={[-0.45, 1.05, 0]} castShadow>
        <boxGeometry args={[0.06, 2.1, 0.16]} />
        <meshStandardMaterial color="#6a7a8a" />
      </mesh>
      {/* Frame right */}
      <mesh position={[0.45, 1.05, 0]} castShadow>
        <boxGeometry args={[0.06, 2.1, 0.16]} />
        <meshStandardMaterial color="#6a7a8a" />
      </mesh>
      {/* Frame top */}
      <mesh position={[0, 2.07, 0]} castShadow>
        <boxGeometry args={[0.96, 0.06, 0.16]} />
        <meshStandardMaterial color="#6a7a8a" />
      </mesh>
      {/* Door panel */}
      <mesh position={[0, 1.0, 0.02]} castShadow>
        <boxGeometry args={[0.78, 2.0, 0.04]} />
        <meshStandardMaterial color="#8a9aaa" />
      </mesh>
      {/* Handle */}
      <mesh position={[0.28, 1.0, 0.05]} castShadow>
        <boxGeometry args={[0.03, 0.08, 0.03]} />
        <meshStandardMaterial color="#c0c8d0" />
      </mesh>
      {/* Window */}
      <mesh position={[0, 1.35, 0.04]}>
        <boxGeometry args={[0.35, 0.3, 0.02]} />
        <meshStandardMaterial color="#d0e0f0" transparent opacity={0.4} />
      </mesh>
    </group>
  );
}

/* ───────── Bedside Table ───────── */
function BedsideTable() {
  return (
    <group position={[0.55, 0, -0.8]}>
      {/* Table top */}
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.04, 0.42]} />
        <meshStandardMaterial color={PALETTE.bedFrame} />
      </mesh>
      {/* Body */}
      <mesh position={[0, 0.275, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.38, 0.51, 0.38]} />
        <meshStandardMaterial color={PALETTE.cabinet} />
      </mesh>
      {/* Drawer */}
      <mesh position={[0, 0.38, 0.195]} castShadow>
        <boxGeometry args={[0.3, 0.14, 0.02]} />
        <meshStandardMaterial color="#5a7a9a" />
      </mesh>
      {/* Handle */}
      <mesh position={[0, 0.38, 0.21]} castShadow>
        <boxGeometry args={[0.06, 0.02, 0.02]} />
        <meshStandardMaterial color="#c0c8d0" />
      </mesh>
    </group>
  );
}

/* ───────── Curtain ───────── */
function Curtain() {
  return (
    <group position={[-0.55, 0, -3.0]}>
      {/* Rod */}
      <mesh position={[0, 2.2, 0]} castShadow rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 1.4, 8]} />
        <meshStandardMaterial color={PALETTE.curtainRod} />
      </mesh>
      {/* Curtain panels */}
      {[-0.4, 0, 0.4].map((x, i) => (
        <mesh key={i} position={[x, 1.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.35, 2.2, 0.03]} />
          <meshStandardMaterial color={PALETTE.curtain} transparent opacity={0.75} />
        </mesh>
      ))}
    </group>
  );
}

/* ───────── ECG Monitor ───────── */
interface ECGMonitorProps {
  vitals?: Vitals | null;
  beep?: boolean;
}

function ECGMonitor({ vitals, beep = true }: ECGMonitorProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const timeRef = useRef(0);

  const canvasSize = useMemo(() => ({ w: 512, h: 320 }), []);

  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvasSize.w;
    canvas.height = canvasSize.h;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    textureRef.current = tex;
    return tex;
  }, [canvasSize.w, canvasSize.h]);

  useFrame((_, delta) => {
    timeRef.current += delta;
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvasSize.w;
    const H = canvasSize.h;
    const t = timeRef.current;

    // Background
    ctx.fillStyle = PALETTE.monitorScreen;
    ctx.fillRect(0, 0, W, H);

    // Grid lines
    ctx.strokeStyle = PALETTE.ecgGrid;
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // ECG Waveform
    const speed = 120;
    const waveY = H * 0.55;
    const amplitude = 35;
    const hr = vitals?.hr ? parseInt(vitals.hr) : 75;
    const freq = hr / 60;

    ctx.strokeStyle = PALETTE.ecgLine;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();

    for (let x = 0; x < W; x++) {
      const phase = (x + t * speed) * 0.02 * freq;
      const cycle = phase % (Math.PI * 2);
      let y = waveY;

      // Simulate P-QRS-T complex
      const inCycle = (cycle / (Math.PI * 2)) % 1;
      if (inCycle > 0.05 && inCycle < 0.12) {
        y -= Math.sin((inCycle - 0.05) / 0.07 * Math.PI) * amplitude * 0.15;
      } else if (inCycle > 0.14 && inCycle < 0.18) {
        y += Math.sin((inCycle - 0.14) / 0.04 * Math.PI) * amplitude * 0.35;
      } else if (inCycle > 0.18 && inCycle < 0.22) {
        y -= Math.sin((inCycle - 0.18) / 0.04 * Math.PI) * amplitude;
      } else if (inCycle > 0.22 && inCycle < 0.28) {
        y += Math.sin((inCycle - 0.22) / 0.06 * Math.PI) * amplitude * 0.6;
      } else if (inCycle > 0.32 && inCycle < 0.45) {
        y -= Math.sin((inCycle - 0.32) / 0.13 * Math.PI) * amplitude * 0.25;
      }

      // Baseline noise
      y += Math.sin(x * 0.1 + t * 3) * 1.5;

      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Beep indicator (flashes on each heartbeat)
    const beatPhase = (t * freq) % 1;
    if (beep && beatPhase < 0.08) {
      ctx.fillStyle = 'rgba(0, 255, 100, 0.35)';
      ctx.fillRect(0, 0, W, H);
      // Beep dot
      ctx.fillStyle = '#00ff88';
      ctx.beginPath();
      ctx.arc(W - 30, 30, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vitals text overlay
    ctx.fillStyle = '#00ff66';
    ctx.font = 'bold 28px system-ui, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const hrText = vitals?.hr ? `${vitals.hr}` : '--';
    const bpText = vitals?.bp ? `${vitals.bp}` : '--/--';
    const spo2Text = vitals?.spo2 ? `${vitals.spo2}%` : '--';

    ctx.fillText(`HR  ${hrText}`, 16, 16);
    ctx.font = 'bold 22px system-ui, monospace';
    ctx.fillStyle = '#44ccff';
    ctx.fillText(`BP  ${bpText}`, 16, 52);
    ctx.fillStyle = '#ffaa44';
    ctx.fillText(`SpO₂  ${spo2Text}`, 16, 86);

    // HR numeric large on right
    ctx.fillStyle = '#00ff66';
    ctx.font = 'bold 64px system-ui, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(hrText, W - 20, H - 80);
    ctx.font = '20px system-ui, monospace';
    ctx.fillText('bpm', W - 20, H - 28);

    texture.needsUpdate = true;
  });

  return (
    <group position={[0.55, 0.88, -0.8]}>
      {/* Monitor case */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.38, 0.26, 0.06]} />
        <meshStandardMaterial color={PALETTE.monitorCase} />
      </mesh>
      {/* Screen */}
      <mesh ref={meshRef} position={[0, 0, 0.031]}>
        <planeGeometry args={[0.34, 0.22]} />
        <meshBasicMaterial map={texture} />
      </mesh>
      {/* Stand arm */}
      <mesh position={[0, -0.2, -0.02]} castShadow>
        <cylinderGeometry args={[0.02, 0.025, 0.18, 8]} />
        <meshStandardMaterial color="#555" />
      </mesh>
      {/* Stand base on table/pole */}
      <mesh position={[0, -0.3, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 0.03, 16]} />
        <meshStandardMaterial color="#444" />
      </mesh>
      {/* Cables going down behind table */}
      <mesh position={[-0.05, -0.42, 0.08]}>
        <cylinderGeometry args={[0.008, 0.008, 0.24, 4]} />
        <meshStandardMaterial color="#333" />
      </mesh>
    </group>
  );
}

/* ───────── Main Scene ───────── */
interface EmergencyRoomSceneProps {
  patientName?: string;
  patientGender?: string;
  patientAge?: number;
  vitals?: Vitals | null;
}

export default function EmergencyRoomScene({
  patientName,
  patientGender,
  patientAge,
  vitals,
}: EmergencyRoomSceneProps) {
  const seed = useMemo(() => {
    return patientName ? `${patientName}-${patientGender}-${patientAge}` : 'default-patient';
  }, [patientName, patientGender, patientAge]);

  return (
    <>
      <Lighting />
      <Floor />
      <Ceiling />
      <Walls />
      <HospitalBed />
      <IVStand />
      <Door />
      <BedsideTable />
      <ECGMonitor vitals={vitals} />
      <StylizedCharacter
        seed={seed}
        gender={patientGender}
        pose="lying"
        lookAtCamera={false}
        position={[0, 0, -1.8]}
        rotation={[0, Math.PI, 0]}
        scale={0.88}
      />
    </>
  );
}
