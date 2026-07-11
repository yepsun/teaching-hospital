import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface SceneCameraProps {
  spawn?: [number, number, number];
  lookAt?: [number, number, number];
  enableLook?: boolean;
}

export function SceneCamera({
  spawn = [0, 1.45, -8],
  lookAt = [0, 1.3, -5],
  enableLook = true,
}: SceneCameraProps) {
  const { camera, gl } = useThree();
  const isDragging = useRef(false);
  const prevMouse = useRef({ x: 0, y: 0 });
  const euler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  useEffect(() => {
    camera.position.set(spawn[0], spawn[1], spawn[2]);
    if (lookAt) {
      camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
      euler.current.setFromQuaternion(camera.quaternion.clone(), 'YXZ');
    }
  }, [camera, spawn, lookAt]);

  useEffect(() => {
    if (!enableLook) {
      isDragging.current = false;
      return;
    }

    const canvas = gl.domElement;

    const onMouseDown = (e: MouseEvent) => {
      isDragging.current = true;
      prevMouse.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return;
      const dx = e.clientX - prevMouse.current.x;
      const dy = e.clientY - prevMouse.current.y;
      prevMouse.current = { x: e.clientX, y: e.clientY };

      euler.current.y -= dx * 0.003;
      euler.current.x -= dy * 0.003;
      const limit = Math.PI / 3;
      euler.current.x = Math.max(-limit, Math.min(limit, euler.current.x));
      camera.quaternion.setFromEuler(euler.current);
    };

    const onMouseUp = () => {
      isDragging.current = false;
    };

    const onMouseLeave = () => {
      isDragging.current = false;
    };

    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [camera, gl, enableLook]);

  return null;
}
